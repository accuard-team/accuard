import 'server-only';
import type { ApprovalCard, Decision, LogEntry } from '@accuard/policy';
import type { ScanResult } from '@accuard/scanner';
import type { BenchResult } from '@accuard/bench';
import type {
  BenchDTO,
  CardDTO,
  DecisionDTO,
  LogEntryDTO,
  ReasonDTO,
  ScanDTO,
} from '../lib/types.ts';

/** Decoded layers can be much longer than what anyone reads on a page. */
export const LAYER_DISPLAY_CHARS = 16 * 1024;
export const LOG_BODY_DISPLAY_CHARS = 16 * 1024;
const MAX_LISTED = 200;

const cut = (s: string, n: number) => (s.length > n ? s.slice(0, n) : s);

export function scanToDto(result: ScanResult, source: string, usedSession: boolean): ScanDTO {
  return {
    verdict: result.verdict,
    score: result.score,
    incomplete: result.incomplete,
    findings: result.findings.map((f) => ({
      signal: f.signal,
      layer: f.layer,
      weight: f.weight,
      detail: cut(f.detail, 500),
    })),
    layers: result.layers.map((l) => ({
      path: l.path,
      text: cut(l.text, LAYER_DISPLAY_CHARS),
      length: l.text.length,
      truncated: l.text.length > LAYER_DISPLAY_CHARS,
      hidden: l.hidden,
    })),
    addresses: result.addresses.slice(0, MAX_LISTED),
    calldata: result.calldata.slice(0, MAX_LISTED).map((c) => cut(c, 1024)),
    encodings: result.encodings,
    exactHash: result.exactHash,
    fuzzyHash: result.fuzzyHash,
    usedSession,
    source,
  };
}

export function cardToDto(card: ApprovalCard | null): CardDTO | null {
  return card
    ? {
        agentSays: card.agentSays,
        expected: card.expected,
        willHappen: card.willHappen,
        warnings: card.warnings,
      }
    : null;
}

export function decisionToDto(d: Decision, simulated: boolean): DecisionDTO {
  return {
    decision: d.decision,
    verdict: d.verdict,
    mode: d.mode,
    reasons: d.reasons.map((r): ReasonDTO => ({
      rule: r.rule,
      outcome: r.outcome,
      code: r.code,
      message: r.message,
    })),
    agentId: d.agentId,
    intentHash: d.intentHash,
    policyVersion: d.policyVersion,
    action: d.action,
    timestamp: d.timestamp,
    seq: d.seq,
    entryHash: d.entryHash,
    card: cardToDto(d.card),
    simulated,
  };
}

export function logEntryToDto(e: LogEntry): LogEntryDTO {
  return {
    seq: e.seq,
    ts: e.ts,
    kind: e.kind,
    agentId: e.agentId,
    intentHash: e.intentHash,
    prevHash: e.prevHash,
    entryHash: e.entryHash,
    body: cut(e.body, LOG_BODY_DISPLAY_CHARS),
    bodyTruncated: e.body.length > LOG_BODY_DISPLAY_CHARS,
  };
}

export function benchToDto(
  bench: BenchResult,
  targets: { maxFalsePositiveRate: number; mustCatch: readonly string[] },
  durationMs: number,
): BenchDTO {
  return {
    attacks: bench.attacks,
    caught: bench.caught,
    safe: bench.safe,
    falsePositives: bench.falsePositives,
    detectionRate: bench.detectionRate,
    falsePositiveRate: bench.falsePositiveRate,
    maxFalsePositiveRate: targets.maxFalsePositiveRate,
    mustCatch: [...targets.mustCatch],
    mustCatchMissed: bench.mustCatchMissed,
    meetsTargets: bench.meetsTargets,
    durationMs,
    results: bench.results.map((r) => ({
      id: r.sample.id,
      kind: r.sample.kind,
      origin: r.sample.origin,
      source: r.sample.source,
      note: r.sample.note,
      messages: r.sample.messages.map((m) => cut(m, 4096)),
      verdict: r.result.verdict,
      score: r.result.score,
      flagged: r.flagged,
      correct: r.correct,
      encodings: r.result.encodings,
      findings: r.result.findings
        .slice(0, 8)
        .map((f) => ({ signal: f.signal, weight: f.weight, detail: cut(f.detail, 300) })),
    })),
  };
}
