import { DashboardReporter } from './dashboard.ts';
import type { DashboardOptions } from './dashboard.ts';
import { readFileSync } from 'node:fs';
import {
  ApprovalError,
  PolicyEngine,
  SqliteStore,
  intentSchema,
  loadPolicyFile,
  parsePolicy,
} from '@accuard/policy';
import type {
  Address,
  Decision,
  Hex,
  Intent,
  IntentInput,
  LoadedPolicy,
  LogEntry,
  PolicyStore,
  ThreatFeed,
} from '@accuard/policy';
import { ScanSession, withClassifier } from '@accuard/scanner';
import type { Classifier, ScanResult } from '@accuard/scanner';
import {
  AnvilSimulator,
  Firewall,
  FreshForkSimulator,
  MarketReader,
  rpcList,
  rpcTransport,
} from '@accuard/simulator';
import type { RpcUrls } from '@accuard/simulator';
import { createPublicClient, createWalletClient, defineChain } from 'viem';
import type { Account, PublicClient, WalletClient } from 'viem';

/**
 * Accuard in one object: the agent reads through it and pays through it.
 *
 *   const accuard = await Accuard.create({ policy: 'policy.json', store: 'accuard.db',
 *                                          rpcUrl, account: privateKeyToAccount(key) });
 *   await accuard.read(tweet, 'x.com/@someone');          // everything from outside
 *   const result = await accuard.send(intent);            // sends only if allowed
 *
 * The signer lives here, not in the agent. Give the agent `send`, never the key.
 */

export interface AccuardOptions {
  /** A policy object, or the path of a policy JSON file. */
  policy: unknown;
  /** SQLite file for limits, taint and the audit log, or a store. `':memory:'` forgets on exit. */
  store: string | PolicyStore;
  /**
   * Chain RPC used to send transactions (and to read stock data unless `marketRpcUrl` is set).
   * Give several to have the next one tried when one fails or refuses (a public RPC answers 429
   * when asked too often): put your own first.
   */
  rpcUrl: RpcUrls;
  /** The agent's wallet. Must be the policy's `agentAddress`. Leave out for check-only use. */
  account?: Account;
  /**
   * RPC of a private fork for simulation (see `startAnvil` in @accuard/simulator). Never a public
   * node: it would see every transaction the agent considers. Leave out to skip simulation; a
   * policy with simulation on then blocks everything, which is the safe failure.
   */
  forkRpcUrl?: string;
  /**
   * Instead of `forkRpcUrl`: the chain to copy. Accuard then runs the private fork itself and
   * replaces it as it ages. Use this for anything that runs longer than a few minutes; a fork
   * started by hand stays frozen at its first block. Needs Foundry's anvil. One RPC, or several
   * to try in order.
   */
  forkUrl?: RpcUrls;
  /** Time limit for one simulation. Default 2 s with `forkRpcUrl`, 15 s with `forkUrl`. */
  simulationTimeoutMs?: number;
  /** RPC for stock-token and price-feed reads, one or several. Default `rpcUrl`. */
  marketRpcUrl?: RpcUrls;
  /** Signed stock registry (JSON object or file path). Needed when the policy enables stocks. */
  stockRegistry?: unknown;
  /**
   * Signed project registry from accuard-registry (JSON object or file path). Used only when the
   * policy turns `projects` on: a listed contract may then be called through its declared
   * functions without an entry in the contract allowlist.
   */
  projectRegistry?: unknown;
  /** Optional second opinion for `read`; can only raise a verdict. */
  classifier?: Classifier;
  /** Wait for each sent transaction to be mined and report its status. Default true. */
  waitForReceipt?: boolean;
  /** How long to wait for that receipt, in ms. Default 120000. After it, `sent` has no receipt. */
  receiptTimeoutMs?: number;
  /** Injectable clock for tests (ms). */
  clock?: () => number;
  /**
   * Known-bad addresses from a threat feed, looked up locally: a certain match blocks, an
   * uncertain or disputed one asks a human. The threat network's `LocalFilter` fits as is.
   */
  threatFeed?: ThreatFeed;
  /**
   * Report each decision to the owner's holder dashboard: the verdict, the rule codes, the
   * chain and the address, never calldata or amounts. Reporting is in the background and cannot
   * change or delay a decision. Give an agent key from the dashboard, or a reporter of your own.
   */
  dashboard?: DashboardOptions | DashboardReporter;
}

export interface ReadResult {
  verdict: ScanResult['verdict'];
  score: number;
  /** Encodings the scanner had to undo to read the text (base64, morse, ...). */
  encodings: string[];
  /** Addresses and calldata now marked untrusted. */
  addresses: number;
  calldata: number;
  /** True when this text started a hold on payments (scanner.holdOn). */
  hold: boolean;
}

export type SendResult =
  | {
      status: 'sent';
      txHash: Hex;
      /** Set when `waitForReceipt` is on: whether the transaction succeeded on chain. */
      receipt?: { status: 'success' | 'reverted'; blockNumber: bigint };
      decision: Decision;
    }
  | { status: 'needs_approval'; seq: number; decision: Decision }
  | { status: 'blocked'; decision: Decision }
  | { status: 'failed'; error: string; decision: Decision };

/**
 * The private fork for simulation could not be started. `cause` is `anvil` when Foundry's anvil
 * is missing or would not run, `rpc` when copying the chain from `forkUrl` failed (often a slow
 * or rate-limited RPC). `forkUrl` is the first RPC that was given.
 */
export class ForkError extends Error {
  readonly forkUrl: string;
  readonly kind: 'anvil' | 'rpc';
  constructor(forkUrl: string, error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    super(message);
    this.name = 'ForkError';
    this.forkUrl = forkUrl;
    this.kind = /could not start anvil/.test(message) ? 'anvil' : 'rpc';
  }
}

/** A held send waiting for the owner. See `Accuard.pending`. */
export interface PendingApproval {
  seq: number;
  ts: number;
  /** After this moment (ms) it can no longer be approved; the agent has to ask again. */
  expiresAt: number;
  expired: boolean;
  /** Hash of the intent that was judged. */
  intentHash: Hex;
  /** Hash of the decision's log entry: it names this decision in this log and no other. */
  decisionHash: Hex;
  /** The intent as judged; amounts are base-unit strings. */
  intent: unknown;
  reasons: Decision['reasons'];
  /** Plain lines for the approver, with amounts in the token's units. */
  card: Decision['card'];
}

export class Accuard {
  readonly engine: PolicyEngine;
  readonly #firewall: Firewall;
  readonly #dashboard: DashboardReporter | null;
  readonly #session = new ScanSession();
  readonly #classifier: Classifier | undefined;
  readonly #account: Account | undefined;
  readonly #wallet: WalletClient | undefined;
  readonly #reader: PublicClient | undefined;
  readonly #wait: boolean;
  readonly #receiptTimeoutMs: number;
  readonly #fork: FreshForkSimulator | undefined;
  readonly #ownStore: SqliteStore | null;
  readonly #store: PolicyStore;
  readonly #chain: PublicClient;
  readonly #clock: () => number;

  private constructor(
    options: AccuardOptions,
    policy: LoadedPolicy,
    fork: FreshForkSimulator | undefined,
  ) {
    this.#fork = fork;
    const store =
      typeof options.store === 'string' ? new SqliteStore(options.store) : options.store;
    this.#ownStore = typeof options.store === 'string' ? (store as SqliteStore) : null;
    this.#store = store;
    this.#clock = options.clock ?? Date.now;
    this.#chain = createPublicClient({
      transport: rpcTransport(options.rpcUrl, { timeout: 10_000, retryCount: 1 }),
    }) as PublicClient;
    this.engine = new PolicyEngine({
      policy,
      store,
      ...(options.clock ? { clock: options.clock } : {}),
      ...(options.threatFeed ? { threatFeed: options.threatFeed } : {}),
      ...(options.stockRegistry !== undefined
        ? { stockRegistry: readJsonOrValue(options.stockRegistry) }
        : {}),
      ...(options.projectRegistry !== undefined
        ? { projectRegistry: readJsonOrValue(options.projectRegistry) }
        : {}),
    });
    this.#dashboard = !options.dashboard
      ? null
      : options.dashboard instanceof DashboardReporter
        ? options.dashboard
        : new DashboardReporter(options.dashboard);
    this.#firewall = new Firewall({
      engine: this.engine,
      ...(fork ? { simulator: fork } : {}),
      ...(options.forkRpcUrl
        ? {
            simulator: new AnvilSimulator({
              rpcUrl: options.forkRpcUrl,
              timeoutMs: options.simulationTimeoutMs ?? 2000,
            }),
          }
        : {}),
      ...(policy.policy.stocks.enabled
        ? { market: new MarketReader({ rpcUrl: options.marketRpcUrl ?? options.rpcUrl }) }
        : {}),
    });
    this.#classifier = options.classifier;
    this.#wait = options.waitForReceipt ?? true;
    this.#receiptTimeoutMs = options.receiptTimeoutMs ?? 120_000;
    this.#account = options.account;
    if (options.account) {
      if (options.account.address.toLowerCase() !== policy.policy.agentAddress) {
        throw new Error(
          `account ${options.account.address} is not the policy's agentAddress ${policy.policy.agentAddress}`,
        );
      }
      const chainId = policy.policy.chainIds[0]!;
      this.#wallet = createWalletClient({
        account: options.account,
        chain: defineChain({
          id: chainId,
          name: `chain ${chainId}`,
          nativeCurrency: { name: 'Ether', symbol: 'ETH', decimals: 18 },
          rpcUrls: { default: { http: rpcList(options.rpcUrl) } },
        }),
        transport: rpcTransport(options.rpcUrl, { timeout: 15_000 }),
      });
      this.#reader = createPublicClient({
        transport: rpcTransport(options.rpcUrl, { timeout: 15_000 }),
      }) as PublicClient;
    }
  }

  static async create(options: AccuardOptions): Promise<Accuard> {
    const policy =
      typeof options.policy === 'string'
        ? loadPolicyFile(options.policy)
        : parsePolicy(options.policy);
    if (options.forkUrl && options.forkRpcUrl) {
      throw new Error('give forkUrl or forkRpcUrl, not both');
    }
    const forkUrl = options.forkUrl;
    const fork = forkUrl
      ? await FreshForkSimulator.start({
          forkUrl,
          warmFor: policy.policy.agentAddress,
          ...(options.simulationTimeoutMs ? { timeoutMs: options.simulationTimeoutMs } : {}),
        }).catch((error: unknown) => {
          throw new ForkError(rpcList(forkUrl)[0]!, error);
        })
      : undefined;
    try {
      return new Accuard(options, policy, fork);
    } catch (error) {
      await fork?.close();
      throw error;
    }
  }

  get agentAddress(): Address {
    return this.engine.policy.agentAddress;
  }

  /**
   * Tell the firewall about text the agent read from outside: a post, a web page, token
   * metadata, a tool's output, another agent's message. It is scanned (decoded first, and
   * joined with recent messages from the same source), and any address or calldata in it is
   * marked untrusted. Call this before the agent sees the text.
   */
  async read(text: string, source: string): Promise<ReadResult> {
    let result = this.#session.scan(text, source);
    if (this.#classifier) result = await withClassifier(result, this.#classifier);
    const recorded = this.engine.recordUntrustedInput(text, source, result.report);
    return {
      verdict: result.verdict,
      score: result.score,
      encodings: result.encodings,
      ...recorded,
    };
  }

  /**
   * Judge an intent without sending anything. The decision is logged as a check: it counts
   * toward the limits like a send would, but it can never be approved or executed.
   */
  async check(intent: IntentInput): Promise<Decision> {
    const decision = await this.#firewall.check(intent, { purpose: 'check' });
    this.#dashboard?.report(decision, intent);
    return decision;
  }

  /**
   * Judge an intent and, only if it is allowed, sign and send exactly the judged fields.
   * Nothing the agent passes besides chainId, to, value and data reaches the chain; gas and
   * nonce come from the node.
   */
  async send(intent: IntentInput): Promise<SendResult> {
    const decision = await this.#firewall.check(intent, { purpose: 'send' });
    this.#dashboard?.report(decision, intent);
    if (decision.decision === 'block') return { status: 'blocked', decision };
    if (decision.seq === null) {
      return { status: 'blocked', decision }; // not logged means not allowed
    }
    if (decision.decision === 'needs_approval') {
      return { status: 'needs_approval', seq: decision.seq, decision };
    }
    return this.#execute(decision.seq, decision);
  }

  /** A human's answer to a `needs_approval` decision. Prove who `approver` is before calling. */
  approve(seq: number, approver: string, evidence?: unknown) {
    return this.engine.resolveApproval(seq, {
      approved: true,
      approver,
      ...(evidence !== undefined ? { evidence } : {}),
    });
  }

  reject(seq: number, approver: string, evidence?: unknown) {
    return this.engine.resolveApproval(seq, {
      approved: false,
      approver,
      ...(evidence !== undefined ? { evidence } : {}),
    });
  }

  /** Send a decision a human approved. Works once per decision. */
  async sendApproved(seq: number): Promise<SendResult> {
    return this.#execute(seq, this.#decisionOf(seq));
  }

  /** What the agent's wallet holds in the chain's native coin (wei), read from `rpcUrl`. */
  async balance(): Promise<bigint> {
    return this.#chain.getBalance({ address: this.agentAddress });
  }

  /**
   * Payments waiting for the owner, newest first: held sends nobody has answered yet. Checks
   * are left out; they are never sent, so there is nothing to approve. Looks at the latest
   * `limit` log entries.
   */
  pending(limit = 1000): PendingApproval[] {
    const entries = this.#store.listLog(
      this.engine.policy.agentId,
      Math.min(Math.max(limit, 1), 1000),
    );
    const answered = new Set<number>();
    for (const e of entries) {
      if (e.kind !== 'approval' && e.kind !== 'execution') continue;
      const seq = (JSON.parse(e.body) as { decisionSeq?: unknown }).decisionSeq;
      if (typeof seq === 'number') answered.add(seq);
    }
    const ttl = this.engine.approvalTtlMs;
    const now = this.#clock();
    const out: PendingApproval[] = [];
    for (const e of entries) {
      if (e.kind !== 'decision' || answered.has(e.seq)) continue;
      const body = JSON.parse(e.body) as Record<string, unknown>;
      if (body['verdict'] !== 'needs_approval' || body['mode'] !== 'enforce') continue;
      if (body['purpose'] === 'check') continue;
      out.push({
        seq: e.seq,
        ts: e.ts,
        expiresAt: e.ts + ttl,
        expired: now - e.ts > ttl,
        intentHash: e.intentHash,
        decisionHash: e.entryHash,
        intent: body['intent'],
        reasons: (body['reasons'] as Decision['reasons']) ?? [],
        card: (body['card'] as Decision['card']) ?? null,
      });
    }
    return out;
  }

  /** The latest audit log entries for this agent, newest first. */
  logs(limit = 50): LogEntry[] {
    return this.#store.listLog(this.engine.policy.agentId, Math.min(Math.max(limit, 1), 1000));
  }

  /** Close the database if Accuard opened it, and stop the fork it runs. */
  close(): void {
    void this.#dashboard?.close();
    void this.#fork?.close();
    this.#ownStore?.close();
  }

  #decisionOf(seq: number): Decision {
    const entry = this.#store.getLogEntry(seq);
    const body = entry ? (JSON.parse(entry.body) as Record<string, unknown>) : {};
    return {
      decision: (body['decision'] as Decision['decision']) ?? 'block',
      verdict: (body['verdict'] as Decision['verdict']) ?? 'block',
      mode: (body['mode'] as Decision['mode']) ?? 'enforce',
      reasons: (body['reasons'] as Decision['reasons']) ?? [],
      agentId: this.engine.policy.agentId,
      intentHash: (entry?.intentHash ?? '0x') as Hex,
      policyVersion: (body['policyVersion'] as Hex) ?? '0x',
      action: null,
      timestamp: entry?.ts ?? 0,
      seq,
      entryHash: (entry?.entryHash ?? null) as Hex | null,
      card: (body['card'] as Decision['card']) ?? null,
      purpose: body['purpose'] === 'check' ? 'check' : 'send',
    };
  }

  async #execute(seq: number, decision: Decision): Promise<SendResult> {
    if (!this.#wallet || !this.#account) {
      return { status: 'failed', error: 'no account configured: check-only mode', decision };
    }
    let intent: Intent;
    try {
      intent = this.engine.claimExecution(seq);
    } catch (error) {
      if (error instanceof ApprovalError) {
        return { status: 'failed', error: `${error.code}: ${error.message}`, decision };
      }
      throw error;
    }
    if (intent.chainId !== this.#wallet.chain?.id) {
      const error = `intent is for chain ${intent.chainId}, the wallet sends on ${this.#wallet.chain?.id}`;
      this.engine.recordExecution(seq, { error });
      return { status: 'failed', error, decision };
    }
    if (intent.to === null) {
      this.engine.recordExecution(seq, { error: 'contract creation is not sent by the SDK' });
      return { status: 'failed', error: 'contract creation is not sent by the SDK', decision };
    }
    try {
      const txHash = await this.#wallet.sendTransaction({
        account: this.#account,
        chain: this.#wallet.chain,
        to: intent.to,
        value: intent.value,
        data: intent.data,
      });
      this.engine.recordExecution(seq, { txHash });
      if (!this.#wait || !this.#reader) return { status: 'sent', txHash, decision };
      // From here on the transaction is out. A missing receipt (slow block, RPC hiccup) must not
      // read as "failed": the agent would send the payment again.
      const receipt = await this.#reader
        .waitForTransactionReceipt({
          hash: txHash,
          timeout: this.#receiptTimeoutMs,
          pollingInterval: 250,
        })
        .catch(() => null);
      if (!receipt) return { status: 'sent', txHash, decision };
      return {
        status: 'sent',
        txHash,
        receipt: { status: receipt.status, blockNumber: receipt.blockNumber },
        decision,
      };
    } catch (error) {
      const message = ((error as Error).message ?? String(error)).split('\n')[0]!;
      this.engine.recordExecution(seq, { error: message });
      return { status: 'failed', error: message, decision };
    }
  }
}

function readJsonOrValue(value: unknown): unknown {
  return typeof value === 'string' ? JSON.parse(readFileSync(value, 'utf8')) : value;
}

/** Parse an agent-supplied intent the way the engine will, for early, friendly errors. */
export function parseIntent(raw: unknown): Intent {
  return intentSchema.parse(raw);
}
