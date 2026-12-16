import { createHash } from 'node:crypto';
import { canonicalize } from '@accuard/policy';
import { scan } from '@accuard/scanner';
import type { ScanResult } from '@accuard/scanner';

/**
 * Tool guard: MCP tool poisoning (OWASP MCP03) and "rug pull" redefinitions.
 *
 * A tool's name, description and parameter schema are instructions to the model, read before
 * the tool is ever called. So:
 *  - each description (and every string in the schema) is scanned when the tool is offered;
 *  - the owner approves a tool once, and its definition is pinned by hash;
 *  - a pinned tool whose definition later changes is disabled until the owner approves again.
 *
 * Pins live in a `PinStore` (in memory by default); keep them in a file or database so they
 * survive restarts, or a changed tool looks new instead of changed.
 */

export interface ToolDefinition {
  name: string;
  description?: string;
  /** JSON Schema of the parameters, as the MCP server or framework gives it. */
  inputSchema?: unknown;
  /** Where the tool comes from: MCP server URL or package. Part of the pin. */
  origin?: string;
}

export type ToolStatus =
  /** Pinned and unchanged: the model may see and call it. */
  | 'approved'
  /** Never approved. Hidden from the model until the owner approves it. */
  | 'unknown'
  /** Was approved, but the definition is different now. Hidden until approved again. */
  | 'changed'
  /** Its text reads as an injection. Hidden; approve only after reading it. */
  | 'poisoned';

export interface ToolCheck {
  name: string;
  status: ToolStatus;
  hash: string;
  scan: { verdict: ScanResult['verdict']; score: number; encodings: string[] };
  /** For `changed`: the hash that was approved. */
  approvedHash?: string;
}

export interface PinStore {
  get(key: string): string | undefined;
  set(key: string, hash: string): void;
  delete(key: string): void;
}

export class MemoryPinStore implements PinStore {
  #pins = new Map<string, string>();
  get(key: string) {
    return this.#pins.get(key);
  }
  set(key: string, hash: string) {
    this.#pins.set(key, hash);
  }
  delete(key: string) {
    this.#pins.delete(key);
  }
}

/** Every string inside a JSON Schema (descriptions, titles, enum values, defaults, ...). */
function schemaStrings(value: unknown, out: string[] = [], depth = 0): string[] {
  if (depth > 32 || out.length > 2000) return out;
  if (typeof value === 'string') out.push(value);
  else if (Array.isArray(value)) for (const v of value) schemaStrings(v, out, depth + 1);
  else if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) {
      out.push(k);
      schemaStrings(v, out, depth + 1);
    }
  }
  return out;
}

const pinKey = (tool: ToolDefinition) => `${tool.origin ?? ''}\u0000${tool.name}`;

export class ToolGuard {
  #pins: PinStore;
  /** Verdict at which a tool is treated as poisoned. Default `suspicious`. */
  #poisonAt: 'suspicious' | 'malicious';

  constructor(options: { pins?: PinStore; poisonAt?: 'suspicious' | 'malicious' } = {}) {
    this.#pins = options.pins ?? new MemoryPinStore();
    this.#poisonAt = options.poisonAt ?? 'suspicious';
  }

  /** Hash of everything the model reads about a tool. */
  static hash(tool: ToolDefinition): string {
    return createHash('sha256')
      .update(
        canonicalize({
          origin: tool.origin ?? null,
          name: tool.name,
          description: tool.description ?? null,
          inputSchema: tool.inputSchema ?? null,
        }),
      )
      .digest('hex');
  }

  check(tool: ToolDefinition): ToolCheck {
    const hash = ToolGuard.hash(tool);
    // Name, description and schema strings together, so instructions split across fields
    // still read as one.
    const text = [tool.name, tool.description ?? '', ...schemaStrings(tool.inputSchema)].join('\n');
    const result = scan(text);
    const scanSummary = {
      verdict: result.verdict,
      score: result.score,
      encodings: result.encodings,
    };
    const approvedHash = this.#pins.get(pinKey(tool));
    const poisoned =
      result.verdict === 'malicious' ||
      (this.#poisonAt === 'suspicious' && result.verdict === 'suspicious');

    let status: ToolStatus;
    if (approvedHash === hash) status = 'approved';
    else if (approvedHash !== undefined) status = 'changed';
    else status = poisoned ? 'poisoned' : 'unknown';
    // An approved tool stays approved only while its text is the text the owner read.
    return {
      name: tool.name,
      status,
      hash,
      scan: scanSummary,
      ...(approvedHash !== undefined && approvedHash !== hash ? { approvedHash } : {}),
    };
  }

  /** Check many tools and keep only those the model may see. */
  filter<T extends ToolDefinition>(tools: readonly T[]): { allowed: T[]; held: ToolCheck[] } {
    const allowed: T[] = [];
    const held: ToolCheck[] = [];
    for (const tool of tools) {
      const c = this.check(tool);
      if (c.status === 'approved') allowed.push(tool);
      else held.push(c);
    }
    return { allowed, held };
  }

  /** The owner approves the tool exactly as it is now. */
  approve(tool: ToolDefinition): string {
    const hash = ToolGuard.hash(tool);
    this.#pins.set(pinKey(tool), hash);
    return hash;
  }

  revoke(tool: Pick<ToolDefinition, 'name' | 'origin'>): void {
    this.#pins.delete(pinKey(tool as ToolDefinition));
  }
}
