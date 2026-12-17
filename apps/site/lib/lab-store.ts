import type {
  Address,
  ApprovalRecord,
  Hex,
  KnownAddress,
  LogEntry,
  PolicyStore,
  TaintKind,
  TaintRecord,
  TokenId,
} from '@accuard/policy';

const ZERO_HASH: Hex = `0x${'00'.repeat(32)}`;
const ATTEMPT_RETENTION_MS = 60 * 60 * 1000;

type Taint = TaintRecord & { agentId: string; kind: TaintKind; value: string };
type Spend = {
  agentId: string;
  token: TokenId;
  amount: bigint;
  logSeq: number;
  ts: number;
  released: boolean;
};

type State = {
  log: LogEntry[];
  attempts: { agentId: string; ts: number }[];
  spends: Spend[];
  known: Map<string, KnownAddress>;
  taint: Map<string, Taint>;
  approvals: Map<number, ApprovalRecord>;
};

const fresh = (): State => ({
  log: [],
  attempts: [],
  spends: [],
  known: new Map(),
  taint: new Map(),
  approvals: new Map(),
});

/**
 * The attack lab's store: the same contract as the SQLite store in @accuard/policy, kept in
 * memory, so the real engine can run in a browser tab. The audit log is the same hash chain,
 * made with the package's own `hashCanonical`. One addition for the lab: `tamper` edits a past
 * entry behind the chain's back, to show that `verifyLog` notices.
 */
export class MemoryStore implements PolicyStore {
  #s = fresh();
  #depth = 0;
  #hash: (value: unknown) => Hex;
  #original = new Map<number, string>();

  constructor(hashCanonical: (value: unknown) => Hex) {
    this.#hash = hashCanonical;
  }

  #entryHash(e: Omit<LogEntry, 'entryHash'>): Hex {
    return this.#hash({
      seq: e.seq,
      ts: e.ts,
      agentId: e.agentId,
      kind: e.kind,
      intentHash: e.intentHash,
      body: e.body,
      prevHash: e.prevHash,
    });
  }

  transaction<T>(fn: () => T): T {
    if (this.#depth > 0) return fn();
    const before = structuredClone(this.#s);
    this.#depth++;
    try {
      return fn();
    } catch (error) {
      this.#s = before;
      throw error;
    } finally {
      this.#depth--;
    }
  }

  recordAttempt(agentId: string, ts: number): void {
    this.#s.attempts = this.#s.attempts.filter((a) => a.ts >= ts - ATTEMPT_RETENTION_MS);
    this.#s.attempts.push({ agentId, ts });
  }
  countAttemptsSince(agentId: string, since: number): number {
    return this.#s.attempts.filter((a) => a.agentId === agentId && a.ts > since).length;
  }

  spentSince(agentId: string, token: TokenId, since: number): bigint {
    let total = 0n;
    for (const s of this.#s.spends) {
      if (s.agentId === agentId && s.token === token && s.ts > since && !s.released) {
        total += s.amount;
      }
    }
    return total;
  }
  reserveSpend(agentId: string, token: TokenId, amount: bigint, logSeq: number, ts: number): void {
    this.#s.spends.push({ agentId, token, amount, logSeq, ts, released: false });
  }
  releaseSpend(logSeq: number): number {
    let n = 0;
    for (const s of this.#s.spends) {
      if (s.logSeq === logSeq && !s.released) {
        s.released = true;
        n++;
      }
    }
    return n;
  }

  getKnownAddress(agentId: string, address: Address): KnownAddress | undefined {
    return this.#s.known.get(`${agentId}|${address}`);
  }
  markAddressKnown(agentId: string, address: Address, ts: number, approvedBy: string): void {
    const key = `${agentId}|${address}`;
    const old = this.#s.known.get(key);
    this.#s.known.set(
      key,
      old
        ? { ...old, lastApprovedAt: ts }
        : { firstApprovedAt: ts, lastApprovedAt: ts, approvedBy },
    );
  }

  addTaint(agentId: string, kind: TaintKind, value: string, source: string, ts: number): void {
    const key = `${agentId}|${kind}|${value}`;
    const old = this.#s.taint.get(key);
    this.#s.taint.set(
      key,
      old
        ? { ...old, source, lastSeen: Math.max(old.lastSeen, ts) }
        : { agentId, kind, value, source, firstSeen: ts, lastSeen: ts },
    );
  }
  getTaint(
    agentId: string,
    kind: TaintKind,
    value: string,
    since: number,
  ): TaintRecord | undefined {
    const t = this.#s.taint.get(`${agentId}|${kind}|${value}`);
    if (!t || t.lastSeen <= since) return undefined;
    return { source: t.source, firstSeen: t.firstSeen, lastSeen: t.lastSeen };
  }
  latestTaint(
    agentId: string,
    kinds: TaintKind[],
    since: number,
  ): (TaintRecord & { kind: TaintKind; value: string }) | undefined {
    let best: Taint | undefined;
    for (const t of this.#s.taint.values()) {
      if (t.agentId !== agentId || !kinds.includes(t.kind) || t.lastSeen <= since) continue;
      if (!best || t.lastSeen > best.lastSeen) best = t;
    }
    if (!best) return undefined;
    return {
      kind: best.kind,
      value: best.value,
      source: best.source,
      firstSeen: best.firstSeen,
      lastSeen: best.lastSeen,
    };
  }
  pruneTaint(agentId: string, before: number): number {
    let n = 0;
    for (const [key, t] of this.#s.taint) {
      if (t.agentId === agentId && t.lastSeen < before) {
        this.#s.taint.delete(key);
        n++;
      }
    }
    return n;
  }

  appendLog(entry: Pick<LogEntry, 'ts' | 'agentId' | 'kind' | 'intentHash' | 'body'>): LogEntry {
    const last = this.#s.log.at(-1);
    const partial = {
      ...entry,
      seq: last ? last.seq + 1 : 1,
      prevHash: last ? last.entryHash : ZERO_HASH,
    };
    const full: LogEntry = { ...partial, entryHash: this.#entryHash(partial) };
    this.#s.log.push(full);
    return full;
  }
  getLogEntry(seq: number): LogEntry | undefined {
    return this.#s.log.find((e) => e.seq === seq);
  }
  listLog(agentId: string, limit: number): LogEntry[] {
    return this.#s.log
      .filter((e) => e.agentId === agentId)
      .slice(-limit)
      .reverse();
  }

  getApproval(logSeq: number): ApprovalRecord | undefined {
    return this.#s.approvals.get(logSeq);
  }
  setApproval(logSeq: number, record: ApprovalRecord): void {
    if (this.#s.approvals.has(logSeq)) throw new Error('This decision is already resolved');
    this.#s.approvals.set(logSeq, record);
  }

  verifyLog(): { ok: true; entries: number } | { ok: false; brokenAtSeq: number; why: string } {
    let prevHash: Hex = ZERO_HASH;
    let expectedSeq = 1;
    for (const entry of this.#s.log) {
      if (entry.seq !== expectedSeq) {
        return { ok: false, brokenAtSeq: expectedSeq, why: 'an entry is missing' };
      }
      if (entry.prevHash !== prevHash) {
        return { ok: false, brokenAtSeq: entry.seq, why: 'does not link to the entry before it' };
      }
      if (this.#entryHash(entry) !== entry.entryHash) {
        return { ok: false, brokenAtSeq: entry.seq, why: 'contents do not match the stored hash' };
      }
      prevHash = entry.entryHash;
      expectedSeq++;
    }
    return { ok: true, entries: this.#s.log.length };
  }

  /** Lab only: rewrite a past entry without touching its hash, as someone with disk access could. */
  tamper(seq: number, edit: (body: string) => string): void {
    const entry = this.#s.log.find((e) => e.seq === seq);
    if (!entry) return;
    if (!this.#original.has(seq)) this.#original.set(seq, entry.body);
    entry.body = edit(entry.body);
  }
  /** Lab only: put every tampered entry back as it was written. */
  restore(): void {
    for (const [seq, body] of this.#original) {
      const entry = this.#s.log.find((e) => e.seq === seq);
      if (entry) entry.body = body;
    }
    this.#original.clear();
  }
  get tampered(): boolean {
    return this.#original.size > 0;
  }
}
