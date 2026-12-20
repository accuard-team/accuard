import type { MarketData } from './market.ts';
import { ProjectRegistry } from './projectRegistry.ts';
import type { ProjectMatch } from './projectRegistry.ts';
import { RegistryError, StockRegistry } from './registry.ts';
import { STOCK_RULES, marketPlan } from './rules/stocks.ts';
import type { MarketPlan } from './rules/stocks.ts';
import { extract } from '@accuard/provenance';
import { keccak256, stringToHex } from 'viem';
import { analyze, totalsByToken } from './analyze.ts';
import type { ApprovalCard } from './card.ts';
import { buildCard } from './card.ts';
import { expectedEffects } from './effects.ts';
import type { Action } from './decode.ts';
import { decodeIntent } from './decode.ts';
import type { LoadedPolicy } from './policy.ts';
import { addressAllowlist } from './rules/addressAllowlist.ts';
import { contractAllowlist } from './rules/contractAllowlist.ts';
import { dailyCap } from './rules/dailyCap.ts';
import { effectMismatch } from './rules/effectMismatch.ts';
import { insufficientFunds } from './rules/insufficientFunds.ts';
import { intentIntegrity } from './rules/intentIntegrity.ts';
import { maxPerTx } from './rules/maxPerTx.ts';
import { newAddressDelay } from './rules/newAddressDelay.ts';
import { noUnlimitedApprove } from './rules/noUnlimitedApprove.ts';
import { threatFeed } from './rules/threatFeed.ts';
import type { ThreatFeed } from './rules/threatFeed.ts';
import { rateLimit } from './rules/rateLimit.ts';
import { recentInjection } from './rules/recentInjection.ts';
import { simulationStatus } from './rules/simulationStatus.ts';
import { tokenAllowlist } from './rules/tokenAllowlist.ts';
import { calldataTaintKey } from './rules/trust.ts';
import type { Finding, Rule, RuleContext } from './rules/types.ts';
import { undeterminedEffect } from './rules/undeterminedEffect.ts';
import { unknownCallee } from './rules/unknownCallee.ts';
import { untrustedAmount } from './rules/untrustedAmount.ts';
import { untrustedCalldata } from './rules/untrustedCalldata.ts';
import { untrustedRecipient } from './rules/untrustedRecipient.ts';
import { walletLoss } from './rules/walletLoss.ts';
import { mergeSimulation } from './simMerge.ts';
import type { Simulation } from './simulation.ts';
import { hashIntent } from './simulation.ts';
import type { Intent, Policy, ScanReport, TokenPolicy } from './schema.ts';
import { formatIssues, intentSchema, scanReportSchema } from './schema.ts';
import type { PolicyStore } from './store.ts';
import type { Address, Hex, TokenId } from './util.ts';
import { ZERO_HASH, canonicalize, hashCanonical } from './util.ts';

export type Verdict = 'allow' | 'block' | 'needs_approval';

export interface DecisionReason extends Finding {
  rule: string;
}

export interface Decision {
  /** What the caller must do. In shadow mode this is always `allow`. */
  decision: Verdict;
  /** What the rules concluded, whatever the mode. */
  verdict: Verdict;
  mode: Policy['mode'];
  /** Why. Empty only when every rule passed. */
  reasons: DecisionReason[];
  agentId: string;
  /** Hash of the fields that would be signed: chainId, from, to, value, data. */
  intentHash: Hex;
  policyVersion: Hex;
  /** What the calldata does. `null` if the intent could not even be parsed. */
  action: Action | null;
  timestamp: number;
  /** Position in the audit log, or `null` if the log could not be written. */
  seq: number | null;
  entryHash: Hex | null;
  /** Plain-language summary for a human approver. `null` if the intent could not be parsed. */
  card: ApprovalCard | null;
  /**
   * `check`: the agent only asked what would happen. A check is never sent, so a held check is
   * not something the owner can approve. `send`: the agent wants it sent.
   */
  purpose: Purpose;
}

export type Purpose = 'check' | 'send';

export interface EvaluateOptions {
  /** Result of running this exact intent on a fork. See @accuard/simulator. */
  simulation?: Simulation;
  /** Chain readings for the tokens this intent touches. See @accuard/market. Needed by the stock rules. */
  market?: MarketData;
  /** `check` when the caller will not send the intent (see `Decision.purpose`). Default `send`. */
  purpose?: Purpose;
}

export interface EngineOptions {
  policy: LoadedPolicy;
  store: PolicyStore;
  /** Returns the current time in milliseconds. Injectable so tests can move the clock. */
  clock?: () => number;
  /** How long a `needs_approval` decision can still be approved. Default 10 minutes. */
  approvalTtlMs?: number;
  /** Known-bad addresses from a threat feed, looked up locally. See the `threatFeed` rule. */
  threatFeed?: ThreatFeed;
  /**
   * The signed stock-token registry, as loaded JSON. Verified against `policy.stocks.registryKeys`
   * when the engine is built; a bad signature throws. Required when `policy.stocks.enabled`.
   */
  stockRegistry?: unknown;
  /**
   * The signed project registry (accuard-registry), as loaded JSON. Verified against
   * `policy.projects.registryKeys` when the engine is built; a bad signature throws. Ignored
   * unless `policy.projects.enabled`.
   */
  projectRegistry?: unknown;
}

export class ApprovalError extends Error {
  code:
    | 'NOT_FOUND'
    | 'NOT_PENDING'
    | 'ALREADY_RESOLVED'
    | 'POLICY_CHANGED'
    | 'EXPIRED'
    | 'BAD_APPROVER'
    | 'BAD_EVIDENCE'
    | 'NOT_EXECUTABLE'
    | 'ALREADY_EXECUTED'
    | 'CHECK_ONLY';
  constructor(code: ApprovalError['code'], message: string) {
    super(message);
    this.name = 'ApprovalError';
    this.code = code;
  }
}

function checkOnly(seq: number): ApprovalError {
  return new ApprovalError('CHECK_ONLY', `Decision ${seq} was only a check. Send it with send.`);
}

/** The order only affects how reasons are listed. Every rule always runs. */
const RULES: readonly Rule[] = [
  intentIntegrity,
  undeterminedEffect,
  tokenAllowlist,
  contractAllowlist,
  addressAllowlist,
  noUnlimitedApprove,
  maxPerTx,
  dailyCap,
  rateLimit,
  newAddressDelay,
  untrustedRecipient,
  untrustedCalldata,
  untrustedAmount,
  simulationStatus,
  effectMismatch,
  insufficientFunds,
  walletLoss,
  unknownCallee,
  recentInjection,
  threatFeed,
  ...STOCK_RULES,
];

const MAX_LOGGED_RAW = 4000;

function describeRaw(raw: unknown): string {
  try {
    return canonicalize(raw).slice(0, MAX_LOGGED_RAW);
  } catch {
    return '[unserialisable input]';
  }
}

function combine(reasons: DecisionReason[]): Verdict {
  if (reasons.some((r) => r.outcome === 'block')) return 'block';
  if (reasons.some((r) => r.outcome === 'needs_approval')) return 'needs_approval';
  return 'allow';
}

/**
 * The policy engine. Give it an intent, get back allow, block or needs_approval, with reasons.
 *
 * Deny by default:
 *  - an intent that does not parse is blocked;
 *  - a token with no limit, or calldata that cannot be read, is blocked;
 *  - a rule that crashes counts as a block;
 *  - if the decision cannot be written to the audit log, the answer is block.
 */
export class PolicyEngine {
  #policy: Policy;
  #version: Hex;
  #store: PolicyStore;
  #clock: () => number;
  #approvalTtlMs: number;
  #threatFeed: ThreatFeed | undefined;
  #tokens: Map<TokenId, TokenPolicy>;
  #addresses: Set<Address>;
  #contracts: Map<Address, Set<Hex> | null>;
  #registry: StockRegistry | null;
  #projects: ProjectRegistry | null;

  constructor(options: EngineOptions) {
    this.#policy = options.policy.policy;
    this.#version = options.policy.version;
    this.#store = options.store;
    this.#clock = options.clock ?? Date.now;
    this.#approvalTtlMs = options.approvalTtlMs ?? 10 * 60 * 1000;
    this.#threatFeed = options.threatFeed;
    this.#tokens = new Map(this.#policy.tokens.map((t) => [t.address, t]));
    this.#addresses = new Set(this.#policy.addressAllowlist.addresses.map((a) => a.address));
    const { stocks } = this.#policy;
    this.#registry =
      stocks.enabled && options.stockRegistry !== undefined && options.stockRegistry !== null
        ? StockRegistry.load(options.stockRegistry, stocks.registryKeys)
        : null;
    if (this.#registry && !this.#policy.chainIds.includes(this.#registry.chainId)) {
      throw new RegistryError(
        `stock registry is for chain ${this.#registry.chainId}, which the policy does not allow`,
      );
    }
    const { projects } = this.#policy;
    this.#projects =
      projects.enabled && options.projectRegistry !== undefined && options.projectRegistry !== null
        ? ProjectRegistry.load(options.projectRegistry, projects.registryKeys)
        : null;
    if (this.#projects && !this.#policy.chainIds.includes(this.#projects.chainId)) {
      throw new RegistryError(
        `project registry is for chain ${this.#projects.chainId}, which the policy does not allow`,
      );
    }
    this.#contracts = new Map(
      this.#policy.contractAllowlist.contracts.map((c) => [
        c.address,
        c.selectors ? new Set(c.selectors) : null,
      ]),
    );
  }

  /**
   * Tell the firewall about text the agent read from an untrusted place: a tweet, token metadata,
   * a web page, a tool's output. Addresses and calldata found in it become suspect for
   * `provenance.taintWindowSeconds`.
   *
   * Pass the injection scanner's `report` (from @accuard/scanner) to also taint what was hidden
   * in decoded layers (Base64, Morse, ...) and, if the text was flagged, start the
   * `scanner.holdSeconds` hold.
   *
   * This can only make the firewall stricter, so it is safe to expose to the agent itself.
   * Throws `RangeError` for text (or a layer) over 4 MiB, and `TypeError` for a malformed
   * report: refusing is safer than recording part of it.
   */
  recordUntrustedInput(
    text: string,
    source: string,
    report?: ScanReport,
  ): { addresses: number; calldata: number; hold: boolean } {
    if (typeof text !== 'string') throw new TypeError('text must be a string');
    if (typeof source !== 'string' || source.length === 0 || source.length > 500) {
      throw new TypeError('source must be a string of 1 to 500 characters');
    }
    let scanReport: ScanReport | undefined;
    if (report !== undefined) {
      const parsed = scanReportSchema.safeParse(report);
      if (!parsed.success) {
        throw new TypeError(`scan report is not valid: ${formatIssues(parsed.error).join('; ')}`);
      }
      scanReport = parsed.data;
    }
    const addresses = new Set<string>();
    const blobs = new Set<string>();
    for (const layer of [text, ...(scanReport?.layers ?? [])]) {
      const found = extract(layer);
      for (const a of found.addresses) addresses.add(a);
      for (const b of found.hexBlobs) blobs.add(b);
    }
    const hold =
      scanReport !== undefined && scanReport.verdict !== 'clean'
        ? (`injection-${scanReport.verdict}` as const)
        : null;

    const agentId = this.#policy.agentId;
    return this.#store.transaction(() => {
      const now = this.#clock();
      for (const address of addresses) {
        this.#store.addTaint(agentId, 'address', address, source, now);
      }
      for (const blob of blobs) {
        this.#store.addTaint(agentId, 'calldata', calldataTaintKey(blob), source, now);
      }
      if (hold && scanReport)
        this.#store.addTaint(agentId, hold, scanReport.fuzzyHash, source, now);
      const keepSeconds = Math.max(
        this.#policy.provenance.taintWindowSeconds,
        this.#policy.scanner.holdSeconds,
      );
      this.#store.pruneTaint(agentId, now - keepSeconds * 1000);
      this.#store.appendLog({
        ts: now,
        agentId,
        kind: 'untrusted-input',
        intentHash: ZERO_HASH,
        body: canonicalize({
          source,
          textHash: keccak256(stringToHex(text)),
          addresses: addresses.size,
          calldata: blobs.size,
          scan: scanReport
            ? {
                verdict: scanReport.verdict,
                score: scanReport.score,
                encodings: scanReport.encodings,
                fuzzyHash: scanReport.fuzzyHash,
                layers: scanReport.layers.length,
              }
            : null,
        }),
      });
      return { addresses: addresses.size, calldata: blobs.size, hold: hold !== null };
    });
  }

  get policyVersion(): Hex {
    return this.#version;
  }

  /** How long a held decision can still be approved, in ms. */
  get approvalTtlMs(): number {
    return this.#approvalTtlMs;
  }

  /**
   * What @accuard/market must read from the chain before `evaluate` can apply the stock rules to
   * this intent. `null` when the stock rules are off or the intent does not parse (it will be
   * blocked anyway). Pass the simulation too, so tokens only it reveals are read.
   */
  marketPlan(raw: unknown, options: Pick<EvaluateOptions, 'simulation'> = {}): MarketPlan | null {
    if (!this.#policy.stocks.enabled || !this.#registry) return null;
    const parsed = intentSchema.safeParse(raw);
    if (!parsed.success) return null;
    const intent = parsed.data;
    const ctx = this.#context(
      intent,
      decodeIntent(intent),
      this.#clock(),
      hashIntent(intent),
      options.simulation,
      undefined,
    );
    return marketPlan(ctx);
  }

  /** Judge one intent. Never throws: any internal failure comes back as a block. */
  evaluate(raw: unknown, options: EvaluateOptions = {}): Decision {
    try {
      // One transaction around read-limits, decide, record-spend. Without it, two intents
      // arriving together could each see room under the daily cap and both go through.
      return this.#store.transaction(() =>
        this.#evaluate(raw, options.simulation, options.market, options.purpose ?? 'send'),
      );
    } catch (error) {
      const verdict: Verdict = 'block';
      return {
        decision: this.#policy.mode === 'shadow' ? 'allow' : verdict,
        verdict,
        mode: this.#policy.mode,
        reasons: [
          {
            rule: 'engine',
            outcome: 'block',
            code: 'ENGINE_ERROR',
            message: `The firewall could not record this decision, so it is blocked: ${(error as Error).message}`,
          },
        ],
        agentId: this.#policy.agentId,
        intentHash: ZERO_HASH,
        policyVersion: this.#version,
        action: null,
        timestamp: this.#clock(),
        seq: null,
        entryHash: null,
        card: null,
        purpose: options.purpose ?? 'send',
      };
    }
  }

  /** The policy this engine enforces, as loaded. */
  get policy(): Readonly<Policy> {
    return this.#policy;
  }

  /** The loaded project registry, or `null` when the policy does not use one. */
  get projectRegistry(): ProjectRegistry | null {
    return this.#projects;
  }

  #listedProject(contract: Address, chainId: number, now: number): ProjectMatch | undefined {
    if (!this.#projects || this.#projects.chainId !== chainId) return undefined;
    return this.#projects.allowed(contract, this.#policy.projects, now);
  }

  #context(
    intent: Intent,
    action: Action,
    now: number,
    intentHash: Hex,
    simulation: Simulation | undefined,
    market: MarketData | undefined,
  ): RuleContext {
    const expected = expectedEffects(intent, action);
    let analysis = analyze(intent, action);
    // A simulation only counts if the policy asks for it and it ran this very intent.
    if (
      this.#policy.simulation.enabled &&
      simulation?.status === 'ok' &&
      simulation.intentHash === intentHash
    ) {
      analysis = mergeSimulation(intent, analysis, expected, simulation, this.#policy);
    }
    return {
      intent,
      intentHash,
      action,
      analysis,
      expected,
      simulation,
      market,
      registry: this.#registry,
      policy: this.#policy,
      store: this.#store,
      now,
      tokenConfig: (token) => this.#tokens.get(token),
      allowedAddresses: this.#addresses,
      allowedContracts: this.#contracts,
      listedProject: (contract) => this.#listedProject(contract, intent.chainId, now),
      projectRegistryExpired: this.#projects?.expired(now) ?? false,
      threatFeed: this.#threatFeed,
    };
  }

  #evaluate(
    raw: unknown,
    simulation: Simulation | undefined,
    market: MarketData | undefined,
    purpose: Purpose,
  ): Decision {
    const now = this.#clock();
    const agentId = this.#policy.agentId;
    const mode = this.#policy.mode;
    const reasons: DecisionReason[] = [];
    let intent: Intent | null = null;
    let action: Action | null = null;
    let ctx: RuleContext | null = null;
    let intentHash: Hex;

    const parsed = intentSchema.safeParse(raw);
    if (!parsed.success) {
      for (const message of formatIssues(parsed.error)) {
        reasons.push({ rule: 'intentSchema', outcome: 'block', code: 'INVALID_INTENT', message });
      }
      intentHash = hashCanonical({ invalid: describeRaw(raw) });
    } else {
      intent = parsed.data;
      intentHash = hashIntent(intent);
      action = decodeIntent(intent);
      ctx = this.#context(intent, action, now, intentHash, simulation, market);
      for (const rule of RULES) {
        try {
          for (const finding of rule.evaluate(ctx)) reasons.push({ rule: rule.name, ...finding });
        } catch (error) {
          reasons.push({
            rule: rule.name,
            outcome: 'block',
            code: 'RULE_ERROR',
            message: `This rule failed to run, so the transaction is blocked: ${(error as Error).message}`,
          });
        }
      }
    }

    // Counted after the rate-limit rule has looked, so the limit means "N already in the window".
    this.#store.recordAttempt(agentId, now);

    const verdict = combine(reasons);
    const decision: Verdict = mode === 'shadow' ? 'allow' : verdict;
    const card: ApprovalCard | null = ctx
      ? {
          ...buildCard(ctx.intent, ctx.expected, simulation, ctx.tokenConfig),
          warnings: reasons.filter((r) => r.rule === 'recentInjection').map((r) => r.message),
        }
      : null;

    const entry = this.#store.appendLog({
      ts: now,
      agentId,
      kind: 'decision',
      intentHash,
      body: canonicalize({
        verdict,
        decision,
        mode,
        purpose,
        reasons,
        card,
        policyVersion: this.#version,
        intent: intent ?? { invalid: describeRaw(raw) },
        action,
        // What a human approval would vouch for, including recipients only the simulation saw.
        counterparties: ctx?.analysis.counterparties ?? [],
        simulation: simulation ?? null,
        market: market ?? null,
      }),
    });

    // Anything that may go on to execute holds its share of the daily cap from this moment.
    // A pending approval holds it too, so queued approvals cannot add up to more than the cap.
    if (ctx !== null && decision !== 'block') {
      for (const [token, amount] of totalsByToken(ctx.analysis.exposures)) {
        if (amount > 0n) this.#store.reserveSpend(agentId, token, amount, entry.seq, now);
      }
    }

    return {
      decision,
      verdict,
      mode,
      reasons,
      agentId,
      intentHash,
      policyVersion: this.#version,
      action,
      timestamp: now,
      seq: entry.seq,
      entryHash: entry.entryHash,
      card,
      purpose,
    };
  }

  /**
   * Take the right to execute decision `seq`, once. Returns the exact intent that was judged;
   * sign and send those fields and nothing else.
   *
   * Executable: an `allow` decision, or a `needs_approval` one a human approved, within
   * `approvalTtlMs` (of the decision, or of the approval) and under the same policy version.
   * A second claim for the same decision throws `ALREADY_EXECUTED`, so a retry or a second
   * process cannot send it twice.
   */
  claimExecution(seq: number): Intent {
    return this.#store.transaction(() => {
      const now = this.#clock();
      const agentId = this.#policy.agentId;
      const entry = this.#store.getLogEntry(seq);
      if (!entry || entry.kind !== 'decision' || entry.agentId !== agentId) {
        throw new ApprovalError('NOT_FOUND', `No decision ${seq} for agent ${agentId}.`);
      }
      const body = JSON.parse(entry.body) as {
        verdict: Verdict;
        decision: Verdict;
        policyVersion: Hex;
        intent: unknown;
        purpose?: Purpose;
      };
      if (body.purpose === 'check') throw checkOnly(seq);
      let since: number;
      if (body.decision === 'allow') {
        since = entry.ts;
      } else {
        const approval = this.#store.getApproval(seq);
        if (body.verdict !== 'needs_approval' || approval?.status !== 'approved') {
          throw new ApprovalError(
            'NOT_EXECUTABLE',
            body.decision === 'block'
              ? `Decision ${seq} was a block.`
              : `Decision ${seq} has not been approved.`,
          );
        }
        since = approval.resolvedAt;
      }
      if (now - since > this.#approvalTtlMs) {
        throw new ApprovalError('EXPIRED', `Decision ${seq} is too old to execute. Ask again.`);
      }
      if (body.policyVersion !== this.#version) {
        throw new ApprovalError(
          'POLICY_CHANGED',
          `The policy changed since decision ${seq}. Evaluate the intent again.`,
        );
      }
      if (this.#store.getExecution(seq)) {
        throw new ApprovalError('ALREADY_EXECUTED', `Decision ${seq} was already executed.`);
      }
      this.#store.claimExecution(seq, now);
      return intentSchema.parse(body.intent);
    });
  }

  /** Log what happened when a claimed decision was sent: its hash, or why sending failed. */
  recordExecution(seq: number, outcome: { txHash: Hex } | { error: string }): void {
    this.#store.transaction(() => {
      const entry = this.#store.getLogEntry(seq);
      if (!entry || !this.#store.getExecution(seq)) {
        throw new ApprovalError('NOT_FOUND', `Decision ${seq} was not claimed for execution.`);
      }
      if ('txHash' in outcome) this.#store.setExecutionTx(seq, outcome.txHash);
      this.#store.appendLog({
        ts: this.#clock(),
        agentId: this.#policy.agentId,
        kind: 'execution',
        intentHash: entry.intentHash,
        body: canonicalize({
          decisionSeq: seq,
          ...('txHash' in outcome
            ? { txHash: outcome.txHash }
            : { error: outcome.error.slice(0, 500) }),
        }),
      });
    });
  }

  /**
   * Record a human's answer to a `needs_approval` decision.
   *
   * Approving makes the recipients known addresses. Rejecting gives back the reserved spend.
   * The caller is responsible for proving who `approver` is (Telegram, dashboard login, …).
   * `evidence` is that proof, such as the approvers' signatures: it is written into the log
   * entry, so anyone holding the log can check it later. JSON only, at most 16 KiB.
   */
  resolveApproval(
    seq: number,
    resolution: { approved: boolean; approver: string; evidence?: unknown },
  ): { status: 'approved' | 'rejected'; intentHash: Hex; newlyKnown: Address[] } {
    if (!/^[\w@.:+-]{1,100}$/.test(resolution.approver)) {
      throw new ApprovalError('BAD_APPROVER', 'Approver id is empty or has unexpected characters.');
    }
    if (resolution.evidence !== undefined) {
      let size: number;
      try {
        size = canonicalize(resolution.evidence).length;
      } catch {
        throw new ApprovalError('BAD_EVIDENCE', 'Approval evidence is not plain JSON.');
      }
      if (size > 16 * 1024) {
        throw new ApprovalError('BAD_EVIDENCE', 'Approval evidence is larger than 16 KiB.');
      }
    }
    return this.#store.transaction(() => {
      const now = this.#clock();
      const agentId = this.#policy.agentId;
      const entry = this.#store.getLogEntry(seq);
      if (!entry || entry.kind !== 'decision' || entry.agentId !== agentId) {
        throw new ApprovalError('NOT_FOUND', `No decision ${seq} for agent ${agentId}.`);
      }
      const body = JSON.parse(entry.body) as {
        verdict: Verdict;
        mode: Policy['mode'];
        policyVersion: Hex;
        intent: unknown;
        counterparties?: Address[];
        purpose?: Purpose;
      };
      if (body.purpose === 'check') throw checkOnly(seq);
      if (body.verdict !== 'needs_approval' || body.mode !== 'enforce') {
        throw new ApprovalError('NOT_PENDING', `Decision ${seq} is not waiting for approval.`);
      }
      if (this.#store.getApproval(seq)) {
        throw new ApprovalError('ALREADY_RESOLVED', `Decision ${seq} was already answered.`);
      }

      const newlyKnown: Address[] = [];
      if (resolution.approved) {
        if (now - entry.ts > this.#approvalTtlMs) {
          throw new ApprovalError('EXPIRED', `Decision ${seq} is too old to approve. Ask again.`);
        }
        // The human approved under the old rules. If the rules changed, the question changed.
        if (body.policyVersion !== this.#version) {
          throw new ApprovalError(
            'POLICY_CHANGED',
            `The policy changed since decision ${seq}. Evaluate the intent again.`,
          );
        }
        const intent = intentSchema.parse(body.intent);
        const counterparties =
          body.counterparties ?? analyze(intent, decodeIntent(intent)).counterparties;
        for (const address of counterparties) {
          if (!this.#store.getKnownAddress(agentId, address)) newlyKnown.push(address);
          this.#store.markAddressKnown(agentId, address, now, resolution.approver);
        }
      } else {
        this.#store.releaseSpend(seq);
      }

      const status = resolution.approved ? 'approved' : 'rejected';
      this.#store.setApproval(seq, { status, resolvedBy: resolution.approver, resolvedAt: now });
      this.#store.appendLog({
        ts: now,
        agentId,
        kind: 'approval',
        intentHash: entry.intentHash,
        body: canonicalize({
          decisionSeq: seq,
          status,
          approver: resolution.approver,
          newlyKnown,
          // Left out when absent, so entries without evidence keep the form they always had.
          ...(resolution.evidence !== undefined ? { evidence: resolution.evidence } : {}),
        }),
      });
      return { status, intentHash: entry.intentHash, newlyKnown };
    });
  }
}
