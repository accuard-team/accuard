import { chmodSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import type { Address, Hex, TokenId } from './util.ts';
import { ZERO_HASH, hashCanonical } from './util.ts';

export interface LogEntry {
  seq: number;
  ts: number;
  agentId: string;
  kind: 'decision' | 'approval' | 'untrusted-input' | 'execution';
  intentHash: Hex;
  /** Canonical JSON of the entry's details. */
  body: string;
  prevHash: Hex;
  entryHash: Hex;
}

export interface KnownAddress {
  firstApprovedAt: number;
  /** The most recent human approval. Taint seen before this moment was seen by that human. */
  lastApprovedAt: number;
  approvedBy: string;
}

/**
 * `address` and `calldata`: values seen in untrusted text. `injection-malicious` and
 * `injection-suspicious`: the scanner flagged something the agent read (value: its fingerprint).
 */
export type TaintKind = 'address' | 'calldata' | 'injection-malicious' | 'injection-suspicious';

export interface TaintRecord {
  source: string;
  firstSeen: number;
  lastSeen: number;
}

export interface ApprovalRecord {
  status: 'approved' | 'rejected';
  resolvedBy: string;
  resolvedAt: number;
}

export interface ExecutionRecord {
  claimedAt: number;
  /** Transaction hash once it was broadcast; `null` before that or if sending failed. */
  txHash: string | null;
}

/** Everything the engine remembers between transactions. */
export interface PolicyStore {
  /** Run `fn` atomically: all of its writes land, or none do. Nested calls join the outer one. */
  transaction<T>(fn: () => T): T;
  recordAttempt(agentId: string, ts: number): void;
  countAttemptsSince(agentId: string, since: number): number;
  spentSince(agentId: string, token: TokenId, since: number): bigint;
  reserveSpend(agentId: string, token: TokenId, amount: bigint, logSeq: number, ts: number): void;
  /** Give back the spend reserved by one decision. Returns how many rows were released. */
  releaseSpend(logSeq: number): number;
  getKnownAddress(agentId: string, address: Address): KnownAddress | undefined;
  markAddressKnown(agentId: string, address: Address, ts: number, approvedBy: string): void;
  /** Remember that `value` appeared in untrusted input. Repeat sightings update `lastSeen`. */
  addTaint(agentId: string, kind: TaintKind, value: string, source: string, ts: number): void;
  /** The taint on `value`, if it was last seen after `since`. */
  getTaint(agentId: string, kind: TaintKind, value: string, since: number): TaintRecord | undefined;
  /** The most recently seen taint of any of `kinds`, if seen after `since`. */
  latestTaint(
    agentId: string,
    kinds: TaintKind[],
    since: number,
  ): (TaintRecord & { kind: TaintKind; value: string }) | undefined;
  /** Forget taint last seen before `before`. Returns how many records were removed. */
  pruneTaint(agentId: string, before: number): number;
  appendLog(entry: Pick<LogEntry, 'ts' | 'agentId' | 'kind' | 'intentHash' | 'body'>): LogEntry;
  getLogEntry(seq: number): LogEntry | undefined;
  listLog(agentId: string, limit: number): LogEntry[];
  getApproval(logSeq: number): ApprovalRecord | undefined;
  setApproval(logSeq: number, record: ApprovalRecord): void;
  verifyLog(): { ok: true; entries: number } | { ok: false; brokenAtSeq: number; why: string };
  getExecution(logSeq: number): ExecutionRecord | undefined;
  /** Mark a decision as being executed. Throws if it already was: each decision runs once. */
  claimExecution(logSeq: number, ts: number): void;
  setExecutionTx(logSeq: number, txHash: string): void;
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS log (
  seq         INTEGER PRIMARY KEY,
  ts          INTEGER NOT NULL,
  agent_id    TEXT    NOT NULL,
  kind        TEXT    NOT NULL,
  intent_hash TEXT    NOT NULL,
  body        TEXT    NOT NULL,
  prev_hash   TEXT    NOT NULL,
  entry_hash  TEXT    NOT NULL
);
CREATE INDEX IF NOT EXISTS log_agent ON log (agent_id, seq);

CREATE TABLE IF NOT EXISTS attempts (
  agent_id TEXT    NOT NULL,
  ts       INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS attempts_agent_ts ON attempts (agent_id, ts);

CREATE TABLE IF NOT EXISTS spends (
  id       INTEGER PRIMARY KEY,
  agent_id TEXT    NOT NULL,
  token    TEXT    NOT NULL,
  amount   TEXT    NOT NULL,
  log_seq  INTEGER NOT NULL,
  ts       INTEGER NOT NULL,
  released INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS spends_agent_token_ts ON spends (agent_id, token, ts);
CREATE INDEX IF NOT EXISTS spends_log_seq ON spends (log_seq);

CREATE TABLE IF NOT EXISTS known_addresses (
  agent_id          TEXT    NOT NULL,
  address           TEXT    NOT NULL,
  first_approved_at INTEGER NOT NULL,
  last_approved_at  INTEGER NOT NULL,
  approved_by       TEXT    NOT NULL,
  PRIMARY KEY (agent_id, address)
);

CREATE TABLE IF NOT EXISTS taint (
  agent_id   TEXT    NOT NULL,
  kind       TEXT    NOT NULL,
  value      TEXT    NOT NULL,
  source     TEXT    NOT NULL,
  first_seen INTEGER NOT NULL,
  last_seen  INTEGER NOT NULL,
  PRIMARY KEY (agent_id, kind, value)
);
CREATE INDEX IF NOT EXISTS taint_last_seen ON taint (agent_id, last_seen);

CREATE TABLE IF NOT EXISTS approvals (
  log_seq     INTEGER PRIMARY KEY,
  status      TEXT    NOT NULL,
  resolved_by TEXT    NOT NULL,
  resolved_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS executions (
  log_seq    INTEGER PRIMARY KEY,
  claimed_at INTEGER NOT NULL,
  tx_hash    TEXT
);
`;

const ATTEMPT_RETENTION_MS = 60 * 60 * 1000;

function entryHash(e: Omit<LogEntry, 'entryHash'>): Hex {
  return hashCanonical({
    seq: e.seq,
    ts: e.ts,
    agentId: e.agentId,
    kind: e.kind,
    intentHash: e.intentHash,
    body: e.body,
    prevHash: e.prevHash,
  });
}

type Row = Record<string, unknown>;

function toEntry(row: Row): LogEntry {
  return {
    seq: Number(row['seq']),
    ts: Number(row['ts']),
    agentId: String(row['agent_id']),
    kind: row['kind'] as LogEntry['kind'],
    intentHash: row['intent_hash'] as Hex,
    body: String(row['body']),
    prevHash: row['prev_hash'] as Hex,
    entryHash: row['entry_hash'] as Hex,
  };
}

/**
 * SQLite-backed store, using Node's built-in driver (no native add-on to compile or trust).
 *
 * The log is a hash chain: each entry's hash covers the one before it, so editing, deleting or
 * reordering a past entry is detectable with `verifyLog()`. It does not stop someone with write
 * access from rebuilding the whole chain. Signing and on-chain anchoring (Phase 9) close that gap.
 */
export class SqliteStore implements PolicyStore {
  #db: DatabaseSync;
  #depth = 0;

  /** @param path a file path, or `:memory:` for a throwaway database (tests, demos). */
  constructor(path: string) {
    this.#db = new DatabaseSync(path);
    if (path !== ':memory:') {
      // The database holds spending history and the audit log: owner-only.
      chmodSync(path, 0o600);
      this.#db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL;');
    }
    this.#db.exec(SCHEMA);
  }

  close(): void {
    this.#db.close();
  }

  transaction<T>(fn: () => T): T {
    if (this.#depth > 0) return fn();
    // IMMEDIATE takes the write lock up front, so two processes cannot both read "under the cap"
    // and then both spend.
    this.#db.exec('BEGIN IMMEDIATE');
    this.#depth++;
    try {
      const result = fn();
      this.#db.exec('COMMIT');
      return result;
    } catch (error) {
      this.#db.exec('ROLLBACK');
      throw error;
    } finally {
      this.#depth--;
    }
  }

  recordAttempt(agentId: string, ts: number): void {
    this.#db.prepare('DELETE FROM attempts WHERE ts < ?').run(ts - ATTEMPT_RETENTION_MS);
    this.#db.prepare('INSERT INTO attempts (agent_id, ts) VALUES (?, ?)').run(agentId, ts);
  }

  countAttemptsSince(agentId: string, since: number): number {
    const row = this.#db
      .prepare('SELECT COUNT(*) AS n FROM attempts WHERE agent_id = ? AND ts > ?')
      .get(agentId, since) as Row | undefined;
    return Number(row?.['n'] ?? 0);
  }

  spentSince(agentId: string, token: TokenId, since: number): bigint {
    const rows = this.#db
      .prepare(
        'SELECT amount FROM spends WHERE agent_id = ? AND token = ? AND ts > ? AND released = 0',
      )
      .all(agentId, token, since) as Row[];
    // Amounts are uint256, far beyond SQLite's 64-bit integers, so they are stored as text and
    // added here.
    let total = 0n;
    for (const row of rows) total += BigInt(String(row['amount']));
    return total;
  }

  reserveSpend(agentId: string, token: TokenId, amount: bigint, logSeq: number, ts: number): void {
    this.#db
      .prepare('INSERT INTO spends (agent_id, token, amount, log_seq, ts) VALUES (?, ?, ?, ?, ?)')
      .run(agentId, token, amount.toString(), logSeq, ts);
  }

  releaseSpend(logSeq: number): number {
    const result = this.#db
      .prepare('UPDATE spends SET released = 1 WHERE log_seq = ? AND released = 0')
      .run(logSeq);
    return Number(result.changes);
  }

  getKnownAddress(agentId: string, address: Address): KnownAddress | undefined {
    const row = this.#db
      .prepare(
        'SELECT first_approved_at, last_approved_at, approved_by FROM known_addresses WHERE agent_id = ? AND address = ?',
      )
      .get(agentId, address) as Row | undefined;
    if (!row) return undefined;
    return {
      firstApprovedAt: Number(row['first_approved_at']),
      lastApprovedAt: Number(row['last_approved_at']),
      approvedBy: String(row['approved_by']),
    };
  }

  markAddressKnown(agentId: string, address: Address, ts: number, approvedBy: string): void {
    // A later approval moves `last_approved_at` but never resets `first_approved_at`, so it
    // cannot restart the new-address waiting period.
    this.#db
      .prepare(
        `INSERT INTO known_addresses (agent_id, address, first_approved_at, last_approved_at, approved_by)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT (agent_id, address) DO UPDATE SET last_approved_at = excluded.last_approved_at`,
      )
      .run(agentId, address, ts, ts, approvedBy);
  }

  addTaint(agentId: string, kind: TaintKind, value: string, source: string, ts: number): void {
    this.#db
      .prepare(
        `INSERT INTO taint (agent_id, kind, value, source, first_seen, last_seen)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT (agent_id, kind, value)
         DO UPDATE SET last_seen = MAX(last_seen, excluded.last_seen), source = excluded.source`,
      )
      .run(agentId, kind, value, source, ts, ts);
  }

  getTaint(
    agentId: string,
    kind: TaintKind,
    value: string,
    since: number,
  ): TaintRecord | undefined {
    const row = this.#db
      .prepare(
        'SELECT source, first_seen, last_seen FROM taint WHERE agent_id = ? AND kind = ? AND value = ? AND last_seen > ?',
      )
      .get(agentId, kind, value, since) as Row | undefined;
    if (!row) return undefined;
    return {
      source: String(row['source']),
      firstSeen: Number(row['first_seen']),
      lastSeen: Number(row['last_seen']),
    };
  }

  latestTaint(
    agentId: string,
    kinds: TaintKind[],
    since: number,
  ): (TaintRecord & { kind: TaintKind; value: string }) | undefined {
    if (kinds.length === 0) return undefined;
    const row = this.#db
      .prepare(
        `SELECT kind, value, source, first_seen, last_seen FROM taint
         WHERE agent_id = ? AND kind IN (${kinds.map(() => '?').join(', ')}) AND last_seen > ?
         ORDER BY last_seen DESC LIMIT 1`,
      )
      .get(agentId, ...kinds, since) as Row | undefined;
    if (!row) return undefined;
    return {
      kind: String(row['kind']) as TaintKind,
      value: String(row['value']),
      source: String(row['source']),
      firstSeen: Number(row['first_seen']),
      lastSeen: Number(row['last_seen']),
    };
  }

  pruneTaint(agentId: string, before: number): number {
    const result = this.#db
      .prepare('DELETE FROM taint WHERE agent_id = ? AND last_seen < ?')
      .run(agentId, before);
    return Number(result.changes);
  }

  appendLog(entry: Pick<LogEntry, 'ts' | 'agentId' | 'kind' | 'intentHash' | 'body'>): LogEntry {
    return this.transaction(() => {
      const last = this.#db
        .prepare('SELECT seq, entry_hash FROM log ORDER BY seq DESC LIMIT 1')
        .get() as Row | undefined;
      const seq = last ? Number(last['seq']) + 1 : 1;
      const prevHash = last ? (last['entry_hash'] as Hex) : ZERO_HASH;
      const partial = { ...entry, seq, prevHash };
      const full: LogEntry = { ...partial, entryHash: entryHash(partial) };
      this.#db
        .prepare(
          'INSERT INTO log (seq, ts, agent_id, kind, intent_hash, body, prev_hash, entry_hash) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        )
        .run(
          full.seq,
          full.ts,
          full.agentId,
          full.kind,
          full.intentHash,
          full.body,
          full.prevHash,
          full.entryHash,
        );
      return full;
    });
  }

  getLogEntry(seq: number): LogEntry | undefined {
    const row = this.#db.prepare('SELECT * FROM log WHERE seq = ?').get(seq) as Row | undefined;
    return row ? toEntry(row) : undefined;
  }

  listLog(agentId: string, limit: number): LogEntry[] {
    const rows = this.#db
      .prepare('SELECT * FROM log WHERE agent_id = ? ORDER BY seq DESC LIMIT ?')
      .all(agentId, limit) as Row[];
    return rows.map(toEntry);
  }

  getApproval(logSeq: number): ApprovalRecord | undefined {
    const row = this.#db
      .prepare('SELECT status, resolved_by, resolved_at FROM approvals WHERE log_seq = ?')
      .get(logSeq) as Row | undefined;
    if (!row) return undefined;
    return {
      status: row['status'] as ApprovalRecord['status'],
      resolvedBy: String(row['resolved_by']),
      resolvedAt: Number(row['resolved_at']),
    };
  }

  setApproval(logSeq: number, record: ApprovalRecord): void {
    // Plain INSERT: the primary key makes a second resolution of the same decision fail.
    this.#db
      .prepare(
        'INSERT INTO approvals (log_seq, status, resolved_by, resolved_at) VALUES (?, ?, ?, ?)',
      )
      .run(logSeq, record.status, record.resolvedBy, record.resolvedAt);
  }

  getExecution(logSeq: number): ExecutionRecord | undefined {
    const row = this.#db
      .prepare('SELECT claimed_at, tx_hash FROM executions WHERE log_seq = ?')
      .get(logSeq) as Row | undefined;
    if (!row) return undefined;
    return {
      claimedAt: Number(row['claimed_at']),
      txHash: row['tx_hash'] === null ? null : String(row['tx_hash']),
    };
  }

  claimExecution(logSeq: number, ts: number): void {
    // Plain INSERT: the primary key makes a second claim fail, even from another process.
    this.#db.prepare('INSERT INTO executions (log_seq, claimed_at) VALUES (?, ?)').run(logSeq, ts);
  }

  setExecutionTx(logSeq: number, txHash: string): void {
    this.#db
      .prepare('UPDATE executions SET tx_hash = ? WHERE log_seq = ? AND tx_hash IS NULL')
      .run(txHash, logSeq);
  }

  verifyLog(): { ok: true; entries: number } | { ok: false; brokenAtSeq: number; why: string } {
    const rows = this.#db.prepare('SELECT * FROM log ORDER BY seq ASC').all() as Row[];
    let prevHash: Hex = ZERO_HASH;
    let expectedSeq = 1;
    for (const row of rows) {
      const entry = toEntry(row);
      if (entry.seq !== expectedSeq) {
        return { ok: false, brokenAtSeq: expectedSeq, why: 'an entry is missing' };
      }
      if (entry.prevHash !== prevHash) {
        return { ok: false, brokenAtSeq: entry.seq, why: 'does not link to the entry before it' };
      }
      if (entryHash(entry) !== entry.entryHash) {
        return { ok: false, brokenAtSeq: entry.seq, why: 'contents do not match the stored hash' };
      }
      prevHash = entry.entryHash;
      expectedSeq++;
    }
    return { ok: true, entries: rows.length };
  }
}
