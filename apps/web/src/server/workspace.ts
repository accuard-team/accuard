import 'server-only';
import { randomBytes } from 'node:crypto';
import { PolicyEngine, SqliteStore, parsePolicy } from '@accuard/policy';
import type { ApprovalCard, LoadedPolicy, ThreatFeed } from '@accuard/policy';
import { ScanSession } from '@accuard/scanner';
import { emptySlot } from './holder.ts';
import type { HolderSlot } from './holder.ts';
import type { ListingChallenge } from './registry.ts';

/**
 * One browser's private, temporary workspace: its own engine, in-memory database, policy and
 * scanner session. Nothing is shared between workspaces and nothing is written to disk.
 */
export interface Workspace {
  readonly id: string;
  readonly createdAt: number;
  lastSeen: number;
  store: SqliteStore;
  engine: PolicyEngine;
  /** The policy as the owner wrote it (shown back in the editor). */
  policyText: string;
  scanSession: ScanSession;
  /** Approval cards of this workspace's decisions, by log seq (the log does not store them). */
  cards: Map<number, ApprovalCard>;
  /** Engine operations so far; a workspace that reaches the cap must be reset. */
  ops: number;
  /** Holder access: the wallet this browser proved it controls, if any. Survives a reset. */
  access: HolderSlot;
  /** Beta packs: rules a holder's workspace can turn on before they are released. */
  packs: BetaPacks;
  /** A registry listing this browser asked to sign, waiting for the signature. */
  listing: ListingChallenge | null;
}

export interface BetaPacks {
  /** The threat-feed rule, fed with the owner's own list. Addresses are lower case. */
  threatList: { on: boolean; addresses: string[] };
}

export const emptyPacks = (): BetaPacks => ({ threatList: { on: false, addresses: [] } });

const NO_HIT = { flagged: false, hits: [] };
const LISTED = {
  flagged: true,
  hits: [{ type: 'bad-address', severity: 'high', disputed: false, certainty: 'exact' as const }],
};

export interface RegistryOptions {
  /** Most workspaces in memory; the least recently used is dropped first. */
  maxSessions: number;
  /** A workspace untouched this long is dropped. */
  idleMs: number;
  /** The policy a new workspace starts with, as pretty-printed JSON text. */
  initialPolicyText: () => string;
  /** Whether this workspace's beta packs apply right now: only while it is a holder's. */
  packsActive?: (ws: Workspace) => boolean;
  clock?: () => number;
}

const MAX_CARDS = 500;

/** 256-bit random id, base64url. Unguessable, so it can stand in for a login in v1. */
export function newSessionId(): string {
  return randomBytes(32).toString('base64url');
}

export const isSessionId = (s: string): boolean => /^[A-Za-z0-9_-]{43}$/.test(s);

/** Parse policy text the way the editor does. Throws PolicyError or SyntaxError. */
export function loadPolicyText(text: string): LoadedPolicy {
  return parsePolicy(JSON.parse(text));
}

export class WorkspaceRegistry {
  readonly #options: Required<RegistryOptions>;
  readonly #workspaces = new Map<string, Workspace>();

  constructor(options: RegistryOptions) {
    this.#options = { clock: Date.now, packsActive: () => false, ...options };
  }

  get size(): number {
    return this.#workspaces.size;
  }

  get idleMs(): number {
    return this.#options.idleMs;
  }

  /** The workspace for `id` if it exists and has not expired. Marks it as used. */
  get(id: string): Workspace | undefined {
    const ws = this.#workspaces.get(id);
    if (!ws) return undefined;
    const now = this.#options.clock();
    if (now - ws.lastSeen > this.#options.idleMs) {
      this.#drop(id);
      return undefined;
    }
    ws.lastSeen = now;
    this.#workspaces.delete(id); // re-insert to keep the map in least-recently-used order
    this.#workspaces.set(id, ws);
    return ws;
  }

  create(): Workspace {
    this.sweep();
    while (this.#workspaces.size >= this.#options.maxSessions) {
      this.#drop(this.#workspaces.keys().next().value!);
    }
    const id = newSessionId();
    const ws = this.#fresh(id, this.#options.clock());
    this.#workspaces.set(id, ws);
    return ws;
  }

  /** Throw away everything in the workspace and start again with the default policy. */
  reset(id: string): Workspace {
    const old = this.#workspaces.get(id);
    if (old) old.store.close();
    const ws = this.#fresh(id, this.#options.clock());
    // Resetting throws away the engine's data, not who the visitor is.
    if (old) ws.access = old.access;
    this.#workspaces.delete(id);
    this.#workspaces.set(id, ws);
    return ws;
  }

  /** Replace the policy. The log and history stay; approvals made under the old policy lapse. */
  setPolicy(ws: Workspace, text: string, loaded: LoadedPolicy): void {
    ws.engine = new PolicyEngine({ policy: loaded, store: ws.store, threatFeed: this.#feed(ws) });
    ws.policyText = text;
  }

  rememberCard(ws: Workspace, seq: number, card: ApprovalCard): void {
    ws.cards.set(seq, card);
    while (ws.cards.size > MAX_CARDS) ws.cards.delete(ws.cards.keys().next().value!);
  }

  /** Drop every expired workspace. */
  sweep(): number {
    const now = this.#options.clock();
    let dropped = 0;
    for (const [id, ws] of this.#workspaces) {
      if (now - ws.lastSeen > this.#options.idleMs) {
        this.#drop(id);
        dropped++;
      }
    }
    return dropped;
  }

  #drop(id: string): void {
    const ws = this.#workspaces.get(id);
    this.#workspaces.delete(id);
    try {
      ws?.store.close();
    } catch {
      // already closed
    }
  }

  /**
   * The workspace's threat feed: its own list, looked up in memory. It reads the list each time,
   * so turning the pack off, or no longer being a holder, takes effect on the next check.
   */
  #feed(ws: Pick<Workspace, 'packs'>): ThreatFeed {
    return {
      checkAddress: (address) => {
        const list = ws.packs.threatList;
        if (!list.on || !this.#options.packsActive(ws as Workspace)) return NO_HIT;
        return list.addresses.includes(address.toLowerCase()) ? LISTED : NO_HIT;
      },
    };
  }

  #fresh(id: string, now: number): Workspace {
    const policyText = this.#options.initialPolicyText();
    const store = new SqliteStore(':memory:');
    const ws = {
      id,
      createdAt: now,
      lastSeen: now,
      store,
      policyText,
      scanSession: new ScanSession(),
      cards: new Map(),
      ops: 0,
      access: emptySlot(),
      packs: emptyPacks(),
      listing: null,
    } as Workspace;
    ws.engine = new PolicyEngine({
      policy: loadPolicyText(policyText),
      store,
      threatFeed: this.#feed(ws),
    });
    return ws;
  }
}
