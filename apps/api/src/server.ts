import { createHash, timingSafeEqual } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { IncomingMessage, Server, ServerResponse } from 'node:http';
import { ApprovalError } from '@accuard/policy';
import type { Accuard } from '@accuard/sdk';
import { z } from 'zod';
import { DeskError } from './approvals.ts';
import type { ApprovalDesk } from './approvals.ts';
import type { ApprovalEvent, Notifier } from './notify.ts';

/**
 * The Accuard HTTP API: the firewall as a service, for agents in another process or language.
 *
 *   POST /v1/scan                 agent   { text, source }          -> read result
 *   POST /v1/check                agent   { intent }                -> decision
 *   POST /v1/send                 agent   { intent }                -> send result
 *   POST /v1/execute/:seq         agent                             -> send an approved decision
 *   GET  /v1/logs?limit=50        agent or owner                    -> audit log entries
 *   GET  /v1/agent                agent or owner                    -> wallet, chains, balance
 *   GET  /v1/pending              agent or owner                    -> sends waiting for the owner
 *   POST /v1/approvals/:seq       owner   { approved, approver }    -> approval result
 *   GET  /v1/health               none
 *
 * With signed approvals configured (`desk`), approvers answer with a wallet signature:
 *
 *   GET    /app                                   none      the approval app (static page)
 *   POST   /v1/approver/challenge  { address }    none      -> sign-in message (EIP-4361)
 *   POST   /v1/approver/session    { message, signature }   -> session token
 *   DELETE /v1/approver/session                   session
 *   GET    /v1/approver/pending                   session   -> what this approver may answer
 *   POST   /v1/approver/decisions/:agentId/:seq   { approved, signature }   -> vote result
 *
 * A vote is authenticated by its EIP-712 signature alone. For an agent with approvers, the
 * owner key can no longer answer unless the config allows it.
 *
 * Every other request gets 404. Bodies are JSON, at most 1 MiB; big integers travel as strings.
 *
 * Keys: `Authorization: Bearer <key>`. Only SHA-256 hashes of keys are configured, and they are
 * compared in constant time. Each key belongs to one agent and has a role. The agent's key can
 * never approve: a hijacked agent must not be able to approve its own payments.
 */

export interface ApiKey {
  agentId: string;
  role: 'agent' | 'owner';
  /** SHA-256 of the key, hex. */
  sha256: string;
}

export interface ApiOptions {
  agents: Map<string, Accuard>;
  keys: ApiKey[];
  maxBodyBytes?: number;
  /** Signed approvals and the approval app. Without it, only the owner key approves. */
  desk?: ApprovalDesk;
  /** Told when a payment starts waiting and when it is answered. */
  notifier?: Notifier;
  clock?: () => number;
}

const MAX_BODY = 1024 * 1024;

const scanBody = z.strictObject({
  text: z.string().max(4 * 1024 * 1024),
  source: z.string().min(1).max(500),
});
const intentBody = z.strictObject({ intent: z.unknown() });
const approvalBody = z.strictObject({
  approved: z.boolean(),
  approver: z.string().regex(/^[\w@.:+-]{1,100}$/),
});

const challengeBody = z.strictObject({ address: z.string().max(64) });
const sessionBody = z.strictObject({
  message: z.string().min(1).max(2000),
  signature: z.string().regex(/^0x[0-9a-fA-F]{130}$/),
});
const voteBody = z.strictObject({
  approved: z.boolean(),
  signature: z.string().regex(/^0x[0-9a-fA-F]{130}$/),
});
/** Approver requests are small; nothing here needs the agent routes' 1 MiB. */
const APPROVER_BODY = 16 * 1024;

/**
 * The approval app's files. The policy allows no inline script or style and no other origin,
 * so text from an agent or a token contract cannot run even if the page mishandled it.
 */
const APP_CSP =
  "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
const APP_FILES: Record<string, { file: string; type: string }> = {
  '/app': { file: 'index.html', type: 'text/html; charset=utf-8' },
  '/app/': { file: 'index.html', type: 'text/html; charset=utf-8' },
  '/app/app.js': { file: 'app.js', type: 'text/javascript; charset=utf-8' },
  '/app/app.css': { file: 'app.css', type: 'text/css; charset=utf-8' },
};
const appCache = new Map<string, Buffer>();
function appFile(name: string): Buffer {
  let data = appCache.get(name);
  if (!data) {
    data = readFileSync(new URL(`./app/${name}`, import.meta.url));
    appCache.set(name, data);
  }
  return data;
}

export function hashKey(key: string): string {
  return createHash('sha256').update(key, 'utf8').digest('hex');
}

class HttpError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function json(res: ServerResponse, status: number, body: unknown): void {
  const text = JSON.stringify(body, (_k, v) => (typeof v === 'bigint' ? v.toString() : v));
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
  });
  res.end(text);
}

async function readBody(req: IncomingMessage, limit: number): Promise<unknown> {
  const type = req.headers['content-type'] ?? '';
  if (!/^application\/json\b/i.test(type))
    throw new HttpError(415, 'Send JSON (content-type: application/json).');
  const declared = Number(req.headers['content-length'] ?? '0');
  if (declared > limit) throw new HttpError(413, 'Body too large.');
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += (chunk as Buffer).length;
    if (size > limit) throw new HttpError(413, 'Body too large.');
    chunks.push(chunk as Buffer);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new HttpError(400, 'Body is not valid JSON.');
  }
}

function parse<T>(schema: z.ZodType<T>, value: unknown): T {
  const r = schema.safeParse(value);
  if (!r.success)
    throw new HttpError(
      400,
      r.error.issues.map((i) => `${i.path.join('.') || 'body'}: ${i.message}`).join('; '),
    );
  return r.data;
}

export function createApi(options: ApiOptions): Server {
  const limit = options.maxBodyBytes ?? MAX_BODY;
  const keys = options.keys.map((k) => ({ ...k, digest: Buffer.from(k.sha256, 'hex') }));
  for (const k of keys) {
    if (k.digest.length !== 32) throw new Error(`key for ${k.agentId} is not a SHA-256 hex hash`);
    if (!options.agents.has(k.agentId)) throw new Error(`key for unknown agent ${k.agentId}`);
  }

  function authenticate(req: IncomingMessage): ApiKey {
    const header = req.headers['authorization'] ?? '';
    const m = /^Bearer ([\x21-\x7e]{16,200})$/.exec(header);
    if (!m) throw new HttpError(401, 'Missing or malformed bearer key.');
    const digest = createHash('sha256').update(m[1]!, 'utf8').digest();
    // Compare against every key, without stopping early, so timing says nothing.
    let found: (typeof keys)[number] | undefined;
    for (const k of keys) if (timingSafeEqual(k.digest, digest) && !found) found = k;
    if (!found) throw new HttpError(401, 'Unknown key.');
    return found;
  }

  const desk = options.desk;
  const notifier = options.notifier;
  const clock = options.clock ?? Date.now;
  const link = desk ? `${desk.origin}/app` : '';

  /** Not awaited: a slow webhook must not hold up the agent or the approver. */
  function notify(event: Omit<ApprovalEvent, 'sentAt' | 'link'>): void {
    if (!notifier || !desk) return;
    void notifier.send({ ...event, sentAt: clock(), link });
  }

  function sessionToken(req: IncomingMessage): string {
    const m = /^Bearer (ac_ses_[\w-]{20,100})$/.exec(req.headers['authorization'] ?? '');
    if (!m) throw new HttpError(401, 'Sign in first.');
    return m[1]!;
  }

  /** Routes for approvers. Returns false if the request is not one of them. */
  async function approverRoute(
    desk: ApprovalDesk,
    req: IncomingMessage,
    res: ServerResponse,
    url: URL,
    method: string,
  ): Promise<boolean> {
    const asset = APP_FILES[url.pathname];
    const isApi = url.pathname.startsWith('/v1/approver/');
    if (!asset && !isApi) return false;
    // The sign-in message names this host, and a wallet compares it with the page's address.
    // Serving the app under any other name would break that check, so refuse instead.
    if ((req.headers['host'] ?? '').toLowerCase() !== desk.host) {
      throw new HttpError(
        421,
        `This server answers approvers at ${desk.origin}. Set publicUrl to the address they use.`,
      );
    }
    if (asset) {
      if (method !== 'GET') throw new HttpError(405, 'GET only.');
      res.writeHead(200, {
        'content-type': asset.type,
        'cache-control': 'no-cache',
        'content-security-policy': APP_CSP,
        'x-content-type-options': 'nosniff',
        'referrer-policy': 'no-referrer',
        'cross-origin-opener-policy': 'same-origin',
      });
      res.end(appFile(asset.file));
      return true;
    }
    if (method === 'POST' && url.pathname === '/v1/approver/challenge') {
      const body = parse(challengeBody, await readBody(req, APPROVER_BODY));
      json(res, 200, desk.challenge(body.address));
      return true;
    }
    if (url.pathname === '/v1/approver/session') {
      if (method === 'POST') {
        const body = parse(sessionBody, await readBody(req, APPROVER_BODY));
        json(res, 200, await desk.openSession(body.message, body.signature as `0x${string}`));
        return true;
      }
      if (method === 'DELETE') {
        desk.closeSession(sessionToken(req));
        json(res, 200, { ok: true });
        return true;
      }
    }
    if (method === 'GET' && url.pathname === '/v1/approver/pending') {
      const who = desk.session(sessionToken(req));
      json(res, 200, { approver: who, now: clock(), ...desk.overview(who.address) });
      return true;
    }
    const vote = /^\/v1\/approver\/decisions\/([\w.:@+-]{1,100})\/(\d{1,15})$/.exec(url.pathname);
    if (method === 'POST' && vote) {
      const body = parse(voteBody, await readBody(req, APPROVER_BODY));
      const agentId = vote[1]!;
      const seq = Number(vote[2]);
      const result = await desk.vote(agentId, seq, body.approved, body.signature as `0x${string}`);
      if (result.status !== 'pending') {
        notify({
          type: 'approval.resolved',
          agentId,
          seq,
          status: result.status,
          approver: result.approver,
        });
      }
      json(res, 200, result);
      return true;
    }
    throw new HttpError(404, 'Not found.');
  }

  async function route(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const url = new URL(req.url ?? '/', 'http://localhost');
    const method = req.method ?? 'GET';
    if (method === 'GET' && url.pathname === '/v1/health') return json(res, 200, { ok: true });
    if (desk && (await approverRoute(desk, req, res, url, method))) return;

    const key = authenticate(req);
    const accuard = options.agents.get(key.agentId)!;
    const agentOnly = () => {
      if (key.role !== 'agent') throw new HttpError(403, 'This needs the agent key.');
    };

    if (method === 'POST' && url.pathname === '/v1/scan') {
      agentOnly();
      const body = parse(scanBody, await readBody(req, limit));
      return json(res, 200, await accuard.read(body.text, body.source));
    }
    if (method === 'POST' && url.pathname === '/v1/check') {
      agentOnly();
      const body = parse(intentBody, await readBody(req, limit));
      return json(res, 200, await accuard.check(body.intent as never));
    }
    if (method === 'POST' && url.pathname === '/v1/send') {
      agentOnly();
      const body = parse(intentBody, await readBody(req, limit));
      const result = await accuard.send(body.intent as never);
      if (result.status === 'needs_approval') {
        notify({
          type: 'approval.requested',
          agentId: key.agentId,
          seq: result.seq,
          expiresAt: result.decision.timestamp + accuard.engine.approvalTtlMs,
          card: result.decision.card,
        });
      }
      return json(res, 200, result);
    }
    const exec = /^\/v1\/execute\/(\d{1,15})$/.exec(url.pathname);
    if (method === 'POST' && exec) {
      agentOnly();
      return json(res, 200, await accuard.sendApproved(Number(exec[1])));
    }
    const approval = /^\/v1\/approvals\/(\d{1,15})$/.exec(url.pathname);
    if (method === 'POST' && approval) {
      if (key.role !== 'owner')
        throw new HttpError(403, 'Only the owner key can approve or reject.');
      if (desk && !desk.ownerKeyAllowed(key.agentId)) {
        throw new HttpError(
          403,
          'This agent takes signed approvals only: an approver answers with their wallet.',
        );
      }
      const body = parse(approvalBody, await readBody(req, limit));
      const seq = Number(approval[1]);
      const result = body.approved
        ? accuard.approve(seq, body.approver)
        : accuard.reject(seq, body.approver);
      notify({
        type: 'approval.resolved',
        agentId: key.agentId,
        seq,
        status: result.status,
        approver: body.approver,
      });
      return json(res, 200, result);
    }
    if (method === 'GET' && url.pathname === '/v1/agent') {
      const policy = accuard.engine.policy;
      const native = policy.tokens.find((t) => t.address === 'native');
      // A balance the RPC would not give is reported as unknown, never as zero.
      const balance = await accuard.balance().then(
        (b) => b.toString(),
        () => null,
      );
      return json(res, 200, {
        agentId: policy.agentId,
        agentAddress: policy.agentAddress,
        chainId: policy.chainIds[0],
        chainIds: policy.chainIds,
        /** Native coin held by the wallet, in wei as a decimal string; `null` if unreadable. */
        balance,
        native: { symbol: native?.symbol ?? 'ETH', decimals: native?.decimals ?? 18 },
      });
    }
    if (method === 'GET' && url.pathname === '/v1/pending') {
      return json(res, 200, { entries: accuard.pending() });
    }
    if (method === 'GET' && url.pathname === '/v1/logs') {
      const n = Number(url.searchParams.get('limit') ?? '50');
      return json(res, 200, { entries: accuard.logs(Number.isFinite(n) ? n : 50) });
    }
    throw new HttpError(404, 'Not found.');
  }

  return createServer((req, res) => {
    route(req, res).catch((error: unknown) => {
      if (error instanceof HttpError) return json(res, error.status, { error: error.message });
      if (error instanceof DeskError) {
        return json(res, error.status, {
          error: error.message,
          ...(error.code ? { code: error.code } : {}),
        });
      }
      if (error instanceof ApprovalError) {
        const status = error.code === 'NOT_FOUND' ? 404 : 409;
        return json(res, status, { error: error.message, code: error.code });
      }
      // Never echo internals to the caller.
      console.error('accuard-api: internal error', error);
      return json(res, 500, { error: 'Internal error.' });
    });
  });
}
