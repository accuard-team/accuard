import { createHash, randomBytes } from 'node:crypto';
import type { Accuard, PendingApproval } from '@accuard/sdk';
import { getAddress, recoverTypedDataAddress, verifyMessage } from 'viem';
import { createSiweMessage, parseSiweMessage, validateSiweMessage } from 'viem/siwe';

/**
 * Signed approvals: a held payment is answered by a wallet signature, not by whoever holds a
 * bearer key.
 *
 * Each approver is an address the owner put in the server config. To answer, an approver signs
 * EIP-712 typed data that names the decision (its log entry hash), the intent hash and a plain
 * summary of what will happen. The server recovers the signer, counts distinct approvers, and
 * resolves the decision once `threshold` of them approved. One rejection is enough to reject.
 * The signatures go into the audit log, so anyone holding the log can check who approved what.
 *
 * Reading the queue needs a session (Sign-In with Ethereum, EIP-4361). A session can only
 * read: a stolen session token cannot approve anything.
 */

type Address = `0x${string}`;
type Hex = `0x${string}`;

export interface Approver {
  name: string;
  /** Lowercase. */
  address: Address;
}

export interface AgentApprovals {
  approvers: Approver[];
  /** How many distinct approvers must approve. One rejection always rejects. */
  threshold: number;
  /** Whether the owner API key may still answer for this agent. Default false. */
  allowOwnerKey: boolean;
}

export const EVIDENCE_SCHEME = 'accuard-approval-eip712-v1';

/**
 * No chain ID in the domain: an approver signs from whatever network their wallet is on. The
 * chain the payment is for is a field of the message, and the decision hash names one decision
 * in one log.
 */
export const APPROVAL_DOMAIN = { name: 'Accuard Approval', version: '1' } as const;

export const APPROVAL_TYPES = {
  Approval: [
    { name: 'agentId', type: 'string' },
    { name: 'chainId', type: 'uint256' },
    { name: 'decision', type: 'uint256' },
    { name: 'intentHash', type: 'bytes32' },
    { name: 'decisionHash', type: 'bytes32' },
    { name: 'summary', type: 'string' },
    { name: 'approved', type: 'bool' },
  ],
} as const;

/** The signed fields, as JSON: integers are decimal strings. */
export interface ApprovalMessage {
  agentId: string;
  chainId: string;
  decision: string;
  intentHash: Hex;
  decisionHash: Hex;
  summary: string;
  approved: boolean;
}

/** What a wallet takes for `eth_signTypedData_v4`. */
export interface ApprovalTypedData {
  domain: typeof APPROVAL_DOMAIN;
  types: typeof APPROVAL_TYPES & { EIP712Domain: { name: string; type: string }[] };
  primaryType: 'Approval';
  message: ApprovalMessage;
}

const SUMMARY_MAX = 400;

/**
 * One line for the wallet's signing screen: what the agent says next to what will happen. The
 * text comes from the agent and the chain, so control characters are removed and it is cut to
 * a fixed length; the hashes, not this line, are what bind the signature.
 */
export function approvalSummary(card: PendingApproval['card']): string {
  if (!card) return 'No summary: the transaction could not be read.';
  const clean = (s: string) =>
    s
      .replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  const text = `Agent says: ${clean(card.agentSays)}. Will happen: ${card.willHappen.map(clean).join('; ')}`;
  return text.length > SUMMARY_MAX ? `${text.slice(0, SUMMARY_MAX - 1)}…` : text;
}

export function approvalTypedData(
  agentId: string,
  chainId: number,
  entry: Pick<PendingApproval, 'seq' | 'intentHash' | 'decisionHash' | 'card'>,
  approved: boolean,
): ApprovalTypedData {
  return {
    domain: APPROVAL_DOMAIN,
    types: {
      EIP712Domain: [
        { name: 'name', type: 'string' },
        { name: 'version', type: 'string' },
      ],
      ...APPROVAL_TYPES,
    },
    primaryType: 'Approval',
    message: {
      agentId,
      chainId: String(chainId),
      decision: String(entry.seq),
      intentHash: entry.intentHash,
      decisionHash: entry.decisionHash,
      summary: approvalSummary(entry.card),
      approved,
    },
  };
}

/** The address that signed `message`, lowercase. Throws if the signature is malformed. */
export async function recoverApprover(message: ApprovalMessage, signature: Hex): Promise<Address> {
  const address = await recoverTypedDataAddress({
    domain: APPROVAL_DOMAIN,
    types: APPROVAL_TYPES,
    primaryType: 'Approval',
    message: {
      ...message,
      chainId: BigInt(message.chainId),
      decision: BigInt(message.decision),
    },
    signature,
  });
  return address.toLowerCase() as Address;
}

export interface ApprovalEvidence {
  scheme: typeof EVIDENCE_SCHEME;
  threshold: number;
  message: ApprovalMessage;
  signatures: { approver: Address; name: string; signature: Hex; at: number }[];
}

/**
 * Check the evidence in an `approval` log entry without trusting the server that wrote it:
 * recover every signature and return the addresses that really signed. Compare them with the
 * approvers you expect, and `message.decisionHash` with the decision entry's hash.
 */
export async function verifyApprovalEvidence(
  evidence: unknown,
): Promise<
  { ok: true; message: ApprovalMessage; signers: Address[] } | { ok: false; why: string }
> {
  const e = evidence as Partial<ApprovalEvidence> | null;
  if (!e || e.scheme !== EVIDENCE_SCHEME || !e.message || !Array.isArray(e.signatures)) {
    return { ok: false, why: 'not signed-approval evidence' };
  }
  const signers: Address[] = [];
  for (const s of e.signatures) {
    let signer: Address;
    try {
      signer = await recoverApprover(e.message, s.signature);
    } catch {
      return { ok: false, why: 'a signature is malformed' };
    }
    if (signer !== s.approver) {
      return { ok: false, why: `a signature is not from ${s.approver}` };
    }
    if (signers.includes(signer)) return { ok: false, why: `${signer} is counted twice` };
    signers.push(signer);
  }
  if (e.message.approved && signers.length < (e.threshold ?? 1)) {
    return { ok: false, why: 'fewer signatures than the threshold' };
  }
  if (signers.length === 0) return { ok: false, why: 'no signatures' };
  return { ok: true, message: e.message, signers };
}

export class DeskError extends Error {
  readonly status: number;
  readonly code: string | undefined;
  constructor(status: number, message: string, code?: string) {
    super(message);
    this.name = 'DeskError';
    this.status = status;
    this.code = code;
  }
}

export interface DeskOptions {
  agents: Map<string, Accuard>;
  approvals: Map<string, AgentApprovals>;
  /** Where approvers reach this server, such as `https://approve.example.com`. */
  publicUrl: string;
  clock?: () => number;
  /** How long a sign-in lasts. Default 12 hours. */
  sessionTtlMs?: number;
}

export interface VoteView {
  address: Address;
  name: string;
  at: number;
}

export interface VoteResult {
  status: 'pending' | 'approved' | 'rejected';
  approvals: number;
  threshold: number;
  approver: Address;
}

const NONCE_TTL_MS = 5 * 60 * 1000;
const MAX_NONCES = 5000;
const MAX_SESSIONS = 5000;

function digest(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

/** Drop the oldest entries (a Map keeps insertion order) until there is room for one more. */
function makeRoom<K, V>(map: Map<K, V>, max: number): void {
  while (map.size >= max) {
    const first = map.keys().next();
    if (first.done) return;
    map.delete(first.value);
  }
}

export class ApprovalDesk {
  readonly origin: string;
  readonly host: string;
  readonly #agents: Map<string, Accuard>;
  readonly #approvals: Map<string, AgentApprovals>;
  readonly #clock: () => number;
  readonly #sessionTtlMs: number;
  readonly #nonces = new Map<string, { address: Address; expiresAt: number }>();
  /** Keyed by the SHA-256 of the token, so a memory dump does not hold usable tokens. */
  readonly #sessions = new Map<string, { address: Address; expiresAt: number }>();
  /** Approvals collected so far, per decision. Kept in memory: a restart asks approvers again. */
  readonly #votes = new Map<
    string,
    { decisionHash: Hex; expiresAt: number; signed: Map<Address, { signature: Hex; at: number }> }
  >();

  constructor(options: DeskOptions) {
    const url = new URL(options.publicUrl);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') {
      throw new Error('publicUrl must be an http or https URL');
    }
    this.origin = url.origin;
    this.host = url.host;
    this.#agents = options.agents;
    this.#approvals = options.approvals;
    this.#clock = options.clock ?? Date.now;
    this.#sessionTtlMs = options.sessionTtlMs ?? 12 * 60 * 60 * 1000;
    for (const [agentId, a] of options.approvals) {
      if (!options.agents.has(agentId)) throw new Error(`approvers for unknown agent ${agentId}`);
      const seen = new Set<string>();
      for (const p of a.approvers) {
        if (p.address !== p.address.toLowerCase() || !/^0x[0-9a-f]{40}$/.test(p.address)) {
          throw new Error(`approver ${p.name} of ${agentId} needs a lowercase 0x address`);
        }
        if (seen.has(p.address)) throw new Error(`approver ${p.address} of ${agentId} is repeated`);
        seen.add(p.address);
      }
      if (a.threshold < 1 || a.threshold > a.approvers.length) {
        throw new Error(
          `agent ${agentId}: threshold must be between 1 and its ${a.approvers.length} approvers`,
        );
      }
      // The agent must never be able to answer for itself.
      const agentAddress = options.agents.get(agentId)!.agentAddress.toLowerCase();
      if (seen.has(agentAddress)) {
        throw new Error(`agent ${agentId}: the agent's own address cannot be an approver`);
      }
    }
  }

  /** Whether `agentId` takes signed approvals at all. */
  has(agentId: string): boolean {
    return this.#approvals.has(agentId);
  }

  /** Whether the owner API key may still answer for `agentId`. */
  ownerKeyAllowed(agentId: string): boolean {
    const a = this.#approvals.get(agentId);
    return !a || a.allowOwnerKey;
  }

  #agentsOf(address: Address): string[] {
    const out: string[] = [];
    for (const [agentId, a] of this.#approvals) {
      if (a.approvers.some((p) => p.address === address)) out.push(agentId);
    }
    return out;
  }

  #prune(now: number): void {
    for (const [k, v] of this.#nonces) if (v.expiresAt <= now) this.#nonces.delete(k);
    for (const [k, v] of this.#sessions) if (v.expiresAt <= now) this.#sessions.delete(k);
    for (const [k, v] of this.#votes) if (v.expiresAt <= now) this.#votes.delete(k);
  }

  /** The Sign-In with Ethereum message `address` must sign to open a session. */
  challenge(rawAddress: string): { message: string } {
    const now = this.#clock();
    this.#prune(now);
    if (!/^0x[0-9a-fA-F]{40}$/.test(rawAddress)) throw new DeskError(400, 'Not an address.');
    const address = rawAddress.toLowerCase() as Address;
    const agentIds = this.#agentsOf(address);
    if (agentIds.length === 0) {
      throw new DeskError(403, 'That address is not an approver here.', 'NOT_APPROVER');
    }
    const nonce = randomBytes(16).toString('hex');
    makeRoom(this.#nonces, MAX_NONCES);
    this.#nonces.set(nonce, { address, expiresAt: now + NONCE_TTL_MS });
    const chainId = this.#agents.get(agentIds[0]!)!.engine.policy.chainIds[0]!;
    const message = createSiweMessage({
      address: getAddress(address),
      chainId,
      domain: this.host,
      nonce,
      uri: this.origin,
      version: '1',
      statement: 'Sign in to see payments waiting for your approval. This signs nothing else.',
      issuedAt: new Date(now),
      expirationTime: new Date(now + NONCE_TTL_MS),
    });
    return { message };
  }

  async openSession(
    message: string,
    signature: Hex,
  ): Promise<{ token: string; expiresAt: number; address: Address; name: string }> {
    const now = this.#clock();
    this.#prune(now);
    const fields = parseSiweMessage(message);
    const nonce = fields.nonce ?? '';
    const issued = this.#nonces.get(nonce);
    // One try per nonce, whatever the outcome.
    this.#nonces.delete(nonce);
    if (!issued) throw new DeskError(401, 'That sign-in request is unknown or was used. Retry.');
    const valid =
      validateSiweMessage({
        address: getAddress(issued.address),
        domain: this.host,
        message: fields,
        nonce,
        time: new Date(now),
      }) &&
      fields.uri === this.origin &&
      fields.expirationTime !== undefined;
    if (!valid) throw new DeskError(401, 'That sign-in message is not for this server.');
    let ok = false;
    try {
      ok = await verifyMessage({ address: getAddress(issued.address), message, signature });
    } catch {
      ok = false;
    }
    if (!ok) throw new DeskError(401, 'The signature does not match the address.');
    const token = `ac_ses_${randomBytes(32).toString('base64url')}`;
    makeRoom(this.#sessions, MAX_SESSIONS);
    const expiresAt = now + this.#sessionTtlMs;
    this.#sessions.set(digest(token), { address: issued.address, expiresAt });
    return { token, expiresAt, address: issued.address, name: this.#nameOf(issued.address) };
  }

  #nameOf(address: Address): string {
    for (const a of this.#approvals.values()) {
      const p = a.approvers.find((x) => x.address === address);
      if (p) return p.name;
    }
    return address;
  }

  /** The approver a session token belongs to. Throws 401 if it is unknown or has expired. */
  session(token: string): { address: Address; name: string } {
    const s = this.#sessions.get(digest(token));
    if (!s || s.expiresAt <= this.#clock()) throw new DeskError(401, 'Sign in again.');
    // Removed from the config since signing in (the desk is rebuilt on restart, but be exact).
    if (this.#agentsOf(s.address).length === 0) throw new DeskError(401, 'Sign in again.');
    return { address: s.address, name: this.#nameOf(s.address) };
  }

  closeSession(token: string): void {
    this.#sessions.delete(digest(token));
  }

  #votesFor(agentId: string, entry: PendingApproval, config: AgentApprovals): VoteView[] {
    const held = this.#votes.get(`${agentId}\n${entry.seq}`);
    if (!held || held.decisionHash !== entry.decisionHash) return [];
    return [...held.signed].map(([address, v]) => ({
      address,
      name: config.approvers.find((p) => p.address === address)?.name ?? address,
      at: v.at,
    }));
  }

  /** Everything `address` may answer, plus recent answers, for the approval app. */
  overview(address: Address) {
    this.#prune(this.#clock());
    return {
      agents: this.#agentsOf(address).map((agentId) => {
        const config = this.#approvals.get(agentId)!;
        const accuard = this.#agents.get(agentId)!;
        const chainId = accuard.engine.policy.chainIds[0]!;
        const entries = accuard.pending().map((entry) => ({
          ...entry,
          summary: approvalSummary(entry.card),
          typedData: approvalTypedData(agentId, chainId, entry, true),
          votes: this.#votesFor(agentId, entry, config),
        }));
        const recent = accuard
          .logs(200)
          .filter((e) => e.kind === 'approval')
          .slice(0, 20)
          .map((e) => {
            const body = JSON.parse(e.body) as {
              decisionSeq: number;
              status: string;
              approver: string;
              evidence?: Partial<ApprovalEvidence>;
            };
            return {
              seq: body.decisionSeq,
              ts: e.ts,
              status: body.status,
              approver: body.approver,
              signedBy:
                body.evidence?.scheme === EVIDENCE_SCHEME
                  ? (body.evidence.signatures ?? []).map((s) => s.name)
                  : null,
            };
          });
        return {
          agentId,
          agentAddress: accuard.agentAddress,
          chainId,
          threshold: config.threshold,
          approvers: config.approvers,
          entries,
          recent,
        };
      }),
    };
  }

  /**
   * Take one approver's signed answer. The signature is the proof of who answers; no session
   * is needed, so a script or a bot holding an approver key can answer too.
   */
  async vote(agentId: string, seq: number, approved: boolean, signature: Hex): Promise<VoteResult> {
    const now = this.#clock();
    this.#prune(now);
    const config = this.#approvals.get(agentId);
    const accuard = this.#agents.get(agentId);
    if (!config || !accuard) {
      throw new DeskError(404, 'That agent does not take signed approvals.');
    }
    const entry = accuard.pending().find((p) => p.seq === seq);
    if (!entry) {
      throw new DeskError(409, `Decision ${seq} is not waiting for approval.`, 'NOT_PENDING');
    }
    const chainId = accuard.engine.policy.chainIds[0]!;
    const { message } = approvalTypedData(agentId, chainId, entry, approved);
    let signer: Address;
    try {
      signer = await recoverApprover(message, signature);
    } catch {
      throw new DeskError(400, 'The signature is malformed.');
    }
    const approver = config.approvers.find((p) => p.address === signer);
    if (!approver) {
      // A signature over other fields (another decision, the opposite answer) lands here too.
      throw new DeskError(
        403,
        'That signature is not an approver signing this answer to this decision.',
        'BAD_SIGNATURE',
      );
    }
    const evidence = (signed: Map<Address, { signature: Hex; at: number }>): ApprovalEvidence => ({
      scheme: EVIDENCE_SCHEME,
      threshold: config.threshold,
      message,
      signatures: [...signed].map(([address, v]) => ({
        approver: address,
        name: config.approvers.find((p) => p.address === address)?.name ?? address,
        signature: v.signature,
        at: v.at,
      })),
    });
    const key = `${agentId}\n${seq}`;

    if (!approved) {
      accuard.reject(seq, signer, evidence(new Map([[signer, { signature, at: now }]])));
      this.#votes.delete(key);
      return { status: 'rejected', approvals: 0, threshold: config.threshold, approver: signer };
    }

    if (entry.expired) {
      throw new DeskError(409, `Decision ${seq} is too old to approve. Ask again.`, 'EXPIRED');
    }
    let held = this.#votes.get(key);
    if (!held || held.decisionHash !== entry.decisionHash) {
      held = { decisionHash: entry.decisionHash, expiresAt: entry.expiresAt, signed: new Map() };
      this.#votes.set(key, held);
    }
    if (!held.signed.has(signer)) held.signed.set(signer, { signature, at: now });
    if (held.signed.size < config.threshold) {
      return {
        status: 'pending',
        approvals: held.signed.size,
        threshold: config.threshold,
        approver: signer,
      };
    }
    const label =
      config.threshold === 1
        ? signer
        : `${held.signed.size}-of-${config.approvers.length}:${signer}`;
    // Throws ApprovalError (expired, policy changed, already answered); the votes stay so a
    // retry after a transient error does not need new signatures.
    accuard.approve(seq, label, evidence(held.signed));
    this.#votes.delete(key);
    return {
      status: 'approved',
      approvals: held.signed.size,
      threshold: config.threshold,
      approver: signer,
    };
  }
}
