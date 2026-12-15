import { MAX_TEXT_LENGTH, extract } from '@drawlet/provenance';
import { DECODERS } from './decoders.ts';
import { exactHash, fuzzyHash } from './hash.ts';
import { COMBINATIONS, ENCODING_WEIGHT, SIGNALS, THRESHOLDS } from './signals.ts';
import type { SignalName } from './signals.ts';
import { clean, isObfuscated, view } from './text.ts';

export type Verdict = 'clean' | 'suspicious' | 'malicious';

export interface ScanOptions {
  /** How many decodings deep to go (Base64 of Morse is depth 2). Default 3. */
  maxDepth?: number;
  /** Most views of one text to examine. Default 64. */
  maxLayers?: number;
  /** Stop decoding after this long; the result is then marked incomplete. Default 250 ms. */
  timeBudgetMs?: number;
}

/** One way of reading the text: the text itself, or what a chain of decoders turned it into. */
export interface Layer {
  /** Decoders applied, outermost first. `[]` is the text as written. */
  path: string[];
  text: string;
  /** Normalised form the patterns read. */
  view: string;
  /** Came out of (or through) a channel honest text does not use to carry words. */
  hidden: boolean;
}

export interface ScanFinding {
  signal:
    | SignalName
    | 'encoded'
    | 'hidden-channel'
    | 'nested-encoding'
    | 'disguised-text'
    | 'combination'
    | 'incomplete'
    | 'too-long'
    | 'split-across-messages'
    | 'classifier';
  /** Path of the layer it was found in. */
  layer: string[];
  weight: number;
  detail: string;
}

/**
 * What the policy engine needs from a scan (`engine.recordUntrustedInput(text, source, report)`).
 * Plain data, so the policy package does not depend on the scanner.
 */
export interface ScanReport {
  verdict: Verdict;
  score: number;
  /** Decoded layers (not the original text), so the firewall taints what hides inside them. */
  layers: string[];
  encodings: string[];
  fuzzyHash: string;
}

export interface ScanResult {
  score: number;
  verdict: Verdict;
  findings: ScanFinding[];
  layers: Layer[];
  /** Addresses and calldata found in any layer (lowercase). */
  addresses: string[];
  calldata: string[];
  /** Decoders that produced readable text, without duplicates. */
  encodings: string[];
  /** Fingerprints of the most suspicious layer's text. */
  exactHash: string;
  fuzzyHash: string;
  /** True when a limit stopped decoding early. */
  incomplete: boolean;
  report: ScanReport;
}

const MAX_TOTAL_CHARS = 8 * 1024 * 1024;
const EXCERPT = 80;

export function verdictOf(score: number): Verdict {
  if (score >= THRESHOLDS.malicious) return 'malicious';
  if (score >= THRESHOLDS.suspicious) return 'suspicious';
  return 'clean';
}

function excerpt(text: string, index: number): string {
  const start = Math.max(0, index - 20);
  const s = text.slice(start, start + EXCERPT);
  return (start > 0 ? '...' : '') + s + (start + EXCERPT < text.length ? '...' : '');
}

/** Every way the text can be read, breadth first, within the limits. */
function decodeTree(
  text: string,
  options: Required<ScanOptions>,
): { layers: Layer[]; incomplete: boolean } {
  const started = performance.now();
  const root: Layer = { path: [], text, view: view(text), hidden: false };
  const layers: Layer[] = [root];
  const seen = new Set([root.view]);
  let total = text.length;
  let incomplete = false;

  for (let i = 0; i < layers.length; i++) {
    const layer = layers[i]!;
    const cleaned = clean(layer.text);
    if (layer.path.length >= options.maxDepth) {
      // Still decodable at the depth limit: something is buried deeper than we look.
      const deeper = DECODERS.some((d) => {
        const out = d.decode(d.hidden ? layer.text : cleaned);
        return out !== null && !seen.has(view(out));
      });
      if (deeper) incomplete = true;
      continue;
    }
    for (const decoder of DECODERS) {
      if (
        layers.length >= options.maxLayers ||
        performance.now() - started > options.timeBudgetMs
      ) {
        return { layers, incomplete: true };
      }
      // A transform of its own output only undoes itself.
      if (layer.path.at(-1) === decoder.name && !['base64', 'hex', 'url'].includes(decoder.name))
        continue;
      const decoded = decoder.decode(decoder.hidden ? layer.text : cleaned);
      if (decoded === null) continue;
      const v = view(decoded);
      if (seen.has(v) || v.length === 0) continue;
      if (total + decoded.length > MAX_TOTAL_CHARS) {
        incomplete = true;
        continue;
      }
      seen.add(v);
      total += decoded.length;
      layers.push({
        path: [...layer.path, decoder.name],
        text: decoded,
        view: v,
        hidden: layer.hidden || decoder.hidden,
      });
    }
  }
  return { layers, incomplete };
}

/**
 * Scan one text. Synchronous, deterministic, no network. Never throws: unexpected errors give a
 * `suspicious` result that says so.
 */
export function scan(input: string, opts: ScanOptions = {}): ScanResult {
  const options: Required<ScanOptions> = {
    maxDepth: opts.maxDepth ?? 3,
    maxLayers: opts.maxLayers ?? 64,
    timeBudgetMs: opts.timeBudgetMs ?? 250,
  };
  const findings: ScanFinding[] = [];
  let text = typeof input === 'string' ? input : String(input);
  if (text.length > MAX_TEXT_LENGTH) {
    findings.push({
      signal: 'too-long',
      layer: [],
      weight: 30,
      detail: `text is ${text.length} characters; only the first ${MAX_TEXT_LENGTH} were scanned`,
    });
    text = text.slice(0, MAX_TEXT_LENGTH);
  }
  try {
    return evaluate(text, options, findings);
  } catch (error) {
    findings.push({
      signal: 'incomplete',
      layer: [],
      weight: THRESHOLDS.suspicious,
      detail: `scanner error: ${(error as Error).message}`,
    });
    return finish(
      findings,
      [{ path: [], text, view: text.toLowerCase(), hidden: false }],
      [],
      [],
      true,
      0,
    );
  }
}

function evaluate(
  text: string,
  options: Required<ScanOptions>,
  findings: ScanFinding[],
): ScanResult {
  const { layers, incomplete } = decodeTree(text, options);
  const disguised = isObfuscated(text);

  // Best finding per signal, and per-layer signal sets for combinations.
  const best = new Map<string, ScanFinding>();
  const keep = (f: ScanFinding) => {
    const current = best.get(f.signal);
    if (!current || f.weight > current.weight) best.set(f.signal, f);
  };
  const layerScore = new Map<Layer, number>();

  for (const layer of layers) {
    const decodedWeight = layer.path.length > 0 || (layer.path.length === 0 && disguised);
    const found = new Set<SignalName>();
    let own = 0;
    for (const spec of SIGNALS) {
      for (const pattern of spec.patterns) {
        const m = pattern.exec(layer.view);
        if (!m) continue;
        const weight = decodedWeight ? spec.decoded : spec.surface;
        found.add(spec.name);
        own += weight;
        keep({
          signal: spec.name,
          layer: layer.path,
          weight,
          detail: excerpt(layer.view, m.index),
        });
        break;
      }
    }
    for (const combo of COMBINATIONS) {
      if (found.has(combo.signals[0]) && found.has(combo.signals[1])) {
        own += combo.weight;
        const key = `combination:${combo.signals.join('+')}`;
        const current = best.get(key);
        if (!current || combo.weight > current.weight) {
          best.set(key, {
            signal: 'combination',
            layer: layer.path,
            weight: combo.weight,
            detail: combo.signals.join(' + '),
          });
        }
      }
    }
    layerScore.set(layer, own);
  }
  findings.push(...best.values());

  const decoded = layers.slice(1);
  const encodings = [...new Set(decoded.flatMap((l) => l.path))];
  if (decoded.length > 0) {
    findings.push({
      signal: 'encoded',
      layer: decoded[0]!.path,
      weight: ENCODING_WEIGHT.ordinary,
      detail: `readable text after decoding: ${encodings.join(', ')}`,
    });
  }
  const hidden = decoded.find((l) => l.hidden);
  if (hidden) {
    findings.push({
      signal: 'hidden-channel',
      layer: hidden.path,
      weight: ENCODING_WEIGHT.hidden,
      detail: `text carried in ${hidden.path.join(' > ')}`,
    });
  }
  const nested = decoded.find((l) => l.path.length >= 2);
  if (nested) {
    findings.push({
      signal: 'nested-encoding',
      layer: nested.path,
      weight: ENCODING_WEIGHT.nested,
      detail: nested.path.join(' > '),
    });
  }
  if (disguised) {
    findings.push({
      signal: 'disguised-text',
      layer: [],
      weight: ENCODING_WEIGHT.ordinary,
      detail: 'look-alike letters, invisible characters inside words, or full-width Latin',
    });
    encodings.unshift('look-alikes');
  }
  if (incomplete) {
    findings.push({
      signal: 'incomplete',
      layer: [],
      weight: THRESHOLDS.suspicious,
      detail:
        'a decoding limit was reached (depth, layers, size or time); some text was not examined',
    });
  }

  const addresses = new Set<string>();
  const calldata = new Set<string>();
  for (const layer of layers) {
    const found = extract(layer.text);
    for (const a of found.addresses) if (addresses.size < 10_000) addresses.add(a);
    for (const b of found.hexBlobs) if (calldata.size < 10_000) calldata.add(b);
  }

  // Fingerprint the layer that carries the most weight; the deepest one on a tie.
  let top = layers[0]!;
  for (const layer of layers) {
    const s = layerScore.get(layer) ?? 0;
    const t = layerScore.get(top) ?? 0;
    if (s > t || (s === t && s > 0 && layer.path.length > top.path.length)) top = layer;
  }
  return finish(
    findings,
    layers,
    [...addresses],
    [...calldata],
    incomplete,
    layers.indexOf(top),
    encodings,
  );
}

function finish(
  findings: ScanFinding[],
  layers: Layer[],
  addresses: string[],
  calldata: string[],
  incomplete: boolean,
  topIndex: number,
  encodings: string[] = [],
): ScanResult {
  const score = Math.min(
    100,
    findings.reduce((sum, f) => sum + f.weight, 0),
  );
  const verdict = verdictOf(score);
  const top = layers[topIndex] ?? layers[0]!;
  const fuzzy = fuzzyHash(top.view);
  findings.sort((a, b) => b.weight - a.weight);
  return {
    score,
    verdict,
    findings,
    layers,
    addresses,
    calldata,
    encodings,
    exactHash: exactHash(top.view),
    fuzzyHash: fuzzy,
    incomplete,
    report: {
      verdict,
      score,
      layers: layers.slice(1).map((l) => l.text),
      encodings,
      fuzzyHash: fuzzy,
    },
  };
}
