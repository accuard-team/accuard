import type {
  BalanceRead,
  DashboardEvent,
  DashboardStore,
  StoredEvent,
} from '../../src/dashboard/core.ts';

type Address = `0x${string}`;

/** The part of a Durable Object's SQLite this store uses. */
export interface Sql {
  exec(
    query: string,
    ...bindings: (string | number | null)[]
  ): {
    toArray(): Record<string, unknown>[];
    one(): Record<string, unknown>;
    readonly rowsWritten: number;
  };
}

/** The dashboard's store on SQLite: one table of decisions, one row of settings per wallet. */
export class SqlStore implements DashboardStore {
  readonly #sql: Sql;

  constructor(sql: Sql) {
    this.#sql = sql;
    sql.exec(`CREATE TABLE IF NOT EXISTS events (
      id INTEGER PRIMARY KEY AUTOINCREMENT, owner TEXT NOT NULL, at INTEGER NOT NULL,
      received INTEGER NOT NULL, agent TEXT NOT NULL, verdict TEXT NOT NULL, kind TEXT NOT NULL,
      codes TEXT NOT NULL, chain_id INTEGER, dest TEXT)`);
    sql.exec('CREATE INDEX IF NOT EXISTS events_owner_at ON events (owner, at DESC, id DESC)');
    sql.exec('CREATE INDEX IF NOT EXISTS events_owner_received ON events (owner, received)');
    sql.exec(`CREATE TABLE IF NOT EXISTS owners (
      owner TEXT PRIMARY KEY, not_before INTEGER NOT NULL DEFAULT 0,
      holds INTEGER, checked_at INTEGER)`);
  }

  add(owner: Address, events: DashboardEvent[], receivedAt: number): void {
    for (const e of events) {
      this.#sql.exec(
        `INSERT INTO events (owner, at, received, agent, verdict, kind, codes, chain_id, dest)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        owner.toLowerCase(),
        e.at,
        receivedAt,
        e.agent,
        e.verdict,
        e.kind,
        e.codes.join(','),
        e.chainId,
        e.to,
      );
    }
  }

  list(owner: Address, limit: number): StoredEvent[] {
    return this.#sql
      .exec(
        `SELECT id, at, agent, verdict, kind, codes, chain_id, dest FROM events
         WHERE owner = ? ORDER BY at DESC, id DESC LIMIT ?`,
        owner.toLowerCase(),
        limit,
      )
      .toArray()
      .map((r) => ({
        id: r['id'] as number,
        at: r['at'] as number,
        agent: r['agent'] as string,
        verdict: r['verdict'] as StoredEvent['verdict'],
        kind: r['kind'] as StoredEvent['kind'],
        codes: r['codes'] === '' ? [] : (r['codes'] as string).split(','),
        chainId: (r['chain_id'] as number | null) ?? null,
        to: (r['dest'] as string | null) ?? null,
      }));
  }

  receivedSince(owner: Address, since: number): number {
    const row = this.#sql
      .exec(
        'SELECT COUNT(*) AS n FROM events WHERE owner = ? AND received >= ?',
        owner.toLowerCase(),
        since,
      )
      .one();
    return row['n'] as number;
  }

  prune(owner: Address, keep: number, before: number): void {
    const key = owner.toLowerCase();
    this.#sql.exec('DELETE FROM events WHERE owner = ? AND at < ?', key, before);
    this.#sql.exec(
      `DELETE FROM events WHERE owner = ? AND id NOT IN (
         SELECT id FROM events WHERE owner = ? ORDER BY at DESC, id DESC LIMIT ?)`,
      key,
      key,
      keep,
    );
  }

  erase(owner: Address): number {
    return this.#sql.exec('DELETE FROM events WHERE owner = ?', owner.toLowerCase()).rowsWritten;
  }

  #owner(owner: Address): Record<string, unknown> | undefined {
    return this.#sql
      .exec('SELECT not_before, holds, checked_at FROM owners WHERE owner = ?', owner.toLowerCase())
      .toArray()[0];
  }

  notBefore(owner: Address): number {
    return (this.#owner(owner)?.['not_before'] as number | undefined) ?? 0;
  }

  setNotBefore(owner: Address, at: number): void {
    this.#sql.exec(
      `INSERT INTO owners (owner, not_before) VALUES (?, ?)
       ON CONFLICT (owner) DO UPDATE SET not_before = excluded.not_before`,
      owner.toLowerCase(),
      at,
    );
  }

  balance(owner: Address): BalanceRead | null {
    const row = this.#owner(owner);
    if (!row || row['checked_at'] === null) return null;
    return { holds: row['holds'] === 1, at: row['checked_at'] as number };
  }

  setBalance(owner: Address, read: BalanceRead): void {
    this.#sql.exec(
      `INSERT INTO owners (owner, holds, checked_at) VALUES (?, ?, ?)
       ON CONFLICT (owner) DO UPDATE SET holds = excluded.holds, checked_at = excluded.checked_at`,
      owner.toLowerCase(),
      read.holds ? 1 : 0,
      read.at,
    );
  }
}
