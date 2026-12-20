/**
 * What the API returns. Shared by the server (which builds these) and the pages (which read
 * them). Big integers arrive as decimal strings.
 */

export type Verdict = 'allow' | 'block' | 'needs_approval';
export type ScanVerdict = 'clean' | 'suspicious' | 'malicious';

export interface ApiError {
  error: string;
  details?: string[];
  requestId?: string;
  retryAfterSeconds?: number;
}

export interface ScanLayerDTO {
  path: string[];
  text: string;
  /** Characters in the full layer; `text` is cut to a display limit. */
  length: number;
  truncated: boolean;
  hidden: boolean;
}

export interface ScanDTO {
  verdict: ScanVerdict;
  score: number;
  incomplete: boolean;
  findings: { signal: string; layer: string[]; weight: number; detail: string }[];
  layers: ScanLayerDTO[];
  addresses: string[];
  calldata: string[];
  encodings: string[];
  exactHash: string;
  fuzzyHash: string;
  /** True when the text was read together with recent messages from the same source. */
  usedSession: boolean;
  source: string;
}

export interface TokenSummary {
  address: string;
  symbol: string;
  decimals: number;
}

export interface WorkspaceDTO {
  policyText: string;
  policy: {
    agentId: string;
    agentAddress: string;
    chainIds: number[];
    mode: 'enforce' | 'shadow';
    version: string;
    simulationEnabled: boolean;
    tokens: TokenSummary[];
  };
  simulation: { available: boolean; reason: string };
  idleMinutes: number;
  ops: number;
  maxOps: number;
}

export interface PolicyResultDTO {
  ok: boolean;
  applied: boolean;
  errors: string[];
  version?: string;
}

export interface ReasonDTO {
  rule: string;
  outcome: 'block' | 'needs_approval';
  code: string;
  message: string;
}

export interface CardDTO {
  agentSays: string;
  expected: string[];
  willHappen: string[];
  warnings: string[];
}

export interface DecisionDTO {
  decision: Verdict;
  verdict: Verdict;
  mode: 'enforce' | 'shadow';
  reasons: ReasonDTO[];
  agentId: string;
  intentHash: string;
  policyVersion: string;
  action: unknown;
  timestamp: number;
  seq: number | null;
  entryHash: string | null;
  card: CardDTO | null;
  simulated: boolean;
}

export interface UntrustedResultDTO {
  recorded: { addresses: number; calldata: number; hold: boolean };
  scan: ScanDTO;
}

export interface LogEntryDTO {
  seq: number;
  ts: number;
  kind: 'decision' | 'approval' | 'untrusted-input' | 'execution';
  agentId: string;
  intentHash: string;
  prevHash: string;
  entryHash: string;
  body: string;
  bodyTruncated: boolean;
}

export interface PendingDTO {
  seq: number;
  ts: number;
  intentHash: string;
  intent: { to: string | null; value: string; data: string; reason: string | null };
  reasons: ReasonDTO[];
  card: CardDTO | null;
  /** Older than the approval window: approving will be refused. */
  expired: boolean;
  /** Made under a different policy: approving will be refused. */
  policyChanged: boolean;
}

export interface ApprovalsDTO {
  agentId: string;
  pending: PendingDTO[];
  log: LogEntryDTO[];
}

export interface ResolveDTO {
  status: 'approved' | 'rejected';
  intentHash: string;
  newlyKnown: string[];
}

export type VerifyDTO =
  { ok: true; entries: number } | { ok: false; brokenAtSeq: number; why: string };

export interface BenchRowDTO {
  id: string;
  kind: 'attack' | 'safe';
  origin: string;
  source: string;
  note: string;
  messages: string[];
  verdict: ScanVerdict;
  score: number;
  flagged: boolean;
  correct: boolean;
  encodings: string[];
  findings: { signal: string; weight: number; detail: string }[];
}

export interface BenchDTO {
  attacks: number;
  caught: number;
  safe: number;
  falsePositives: number;
  detectionRate: number;
  falsePositiveRate: number;
  maxFalsePositiveRate: number;
  mustCatch: string[];
  mustCatchMissed: string[];
  meetsTargets: boolean;
  durationMs: number;
  results: BenchRowDTO[];
}

/** Holder access: the token, what a holder gets, and this workspace's wallet if it proved one. */
export interface HolderDTO {
  token: {
    symbol: string;
    address: string;
    chainId: number;
    chainName: string;
    /** The least a wallet must hold, in words: "10,000 ACRD". */
    min: string;
  };
  holder: {
    address: string;
    /** In words: "12,500 ACRD". */
    balance: string;
    since: number;
    checkedAt: number;
  } | null;
  limits: {
    free: { perMinute: number; burst: number; actions: number };
    holder: { perMinute: number; burst: number; actions: number };
  };
  /** The hosted threat feed a holder can make a key for, or null while none is open. */
  feed: { url: string; publisher: string } | null;
}

export interface ChallengeDTO {
  message: string;
  expires: number;
}

export type ListingStatus = 'listed' | 'lapsed' | 'checking';

export interface ListingDTO {
  agent: string;
  name: string;
  owner: string;
  listedAt: number;
  /** `lapsed`: the owner's wallet no longer holds the minimum. `checking`: not read yet. */
  status: ListingStatus;
  /** What the owner signed. Only sent when one agent is looked up. */
  proof?: { message: string; signature: string };
}

export interface RegistryDTO {
  token: { symbol: string; min: string; chainName: string };
  /** All listings, not only the ones sent. */
  total: number;
  maxPerOwner: number;
  /** This workspace's holder wallet, which may list and remove. */
  owner: string | null;
  /** Newest first; or the one agent that was looked up, if it is listed. */
  listings: ListingDTO[];
}

/** A rule a holder's workspace can turn on before it is released. */
export interface PackDTO {
  id: 'threat-list';
  title: string;
  what: string;
  /** Where the rule's code is today. */
  stage: string;
  on: boolean;
  addresses: string[];
  max: number;
}

export interface PacksDTO {
  holder: boolean;
  packs: PackDTO[];
}

export interface PolicyTemplateDTO {
  id: string;
  title: string;
  what: string;
  /** Only sent to a holder's workspace. */
  policyText?: string;
}

export interface TemplatesDTO {
  holder: boolean;
  templates: PolicyTemplateDTO[];
}

export interface LogExportDTO {
  agentId: string;
  exportedAt: string;
  chain: VerifyDTO;
  entries: LogEntryDTO[];
}
