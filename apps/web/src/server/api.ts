import 'server-only';
import { randomUUID, timingSafeEqual } from 'node:crypto';
import { TARGETS, runBench } from '@accuard/bench';
import { ApprovalError, PolicyError } from '@accuard/policy';
import type { Decision } from '@accuard/policy';
import { scan } from '@accuard/scanner';
import { Firewall } from '@accuard/simulator';
import { getAddress, isAddress } from 'viem';
import type { Address, Hex } from 'viem';
import type { z } from 'zod';
import { LIMITS } from '../lib/limits.ts';
import type {
  ApprovalsDTO,
  ChallengeDTO,
  HolderDTO,
  LogExportDTO,
  PacksDTO,
  RegistryDTO,
  PendingDTO,
  PolicyResultDTO,
  ReasonDTO,
  ResolveDTO,
  TemplatesDTO,
  UntrustedResultDTO,
  VerifyDTO,
  WorkspaceDTO,
} from '../lib/types.ts';
import type { App } from './app.ts';
import {
  HttpError,
  checkSameOrigin,
  clientKey,
  cookieName,
  errorResponse,
  json,
  readCookie,
  readJson,
  sessionCookie,
} from './http.ts';
import { HolderError } from './holder.ts';
import type { Holder } from './holder.ts';
import { RegistryError } from './registry.ts';
import type { Listing } from './registry.ts';
import type { TakeResult } from './rateLimit.ts';
import {
  THREAT_LIST_MAX,
  approveBody,
  challengeBody,
  checkBody,
  holderVerifyBody,
  issues,
  listingBody,
  listingRemoveBody,
  listingSignBody,
  packBody,
  policyBody,
  scanBody,
  stateBody,
  untrustedBody,
} from './schemas.ts';
import { benchToDto, cardToDto, decisionToDto, logEntryToDto, scanToDto } from './serialize.ts';
import { SimulationBusy, SimulationUnavailable } from './simulation.ts';
import { templateList, templatesFor } from './templates.ts';
import type { Workspace } from './workspace.ts';
import { isSessionId, loadPolicyText } from './workspace.ts';

const APPROVER = 'workspace-owner';
/** The engine's default: a needs_approval decision can be approved for 10 minutes. */
const APPROVAL_WINDOW_MS = 10 * 60 * 1000;
const LOG_LIMIT = 200;
/** An export carries the whole log, up to this many entries. */
const EXPORT_LIMIT = 50_000;

type Handler = (request: Request) => Promise<Response>;

interface Ctx {
  request: Request;
  ws: Workspace;
}

function limited(result: TakeResult, what: string): void {
  if (!result.ok) {
    throw new HttpError(
      429,
      `Too many requests (${what}). Try again in ${result.retryAfterSeconds} s.`,
      undefined,
      { 'retry-after': String(result.retryAfterSeconds) },
    );
  }
}

function parse<S extends z.ZodType>(schema: S, raw: unknown): z.infer<S> {
  const result = schema.safeParse(raw);
  if (!result.success) throw new HttpError(400, 'The request is not valid.', issues(result.error));
  return result.data;
}

export function makeHandlers(app: App) {
  const { registry, limits, config, holders, agents } = app;

  /** A holder's workspace has its own, larger bucket and a higher cap on actions. */
  const bucketFor = (ws: Workspace) =>
    holders.current(ws.access) ? limits.perHolder : limits.perSession;
  const maxOpsFor = (ws: Workspace) =>
    holders.current(ws.access) ? config.maxOpsPerHolder : config.maxOpsPerWorkspace;

  /** Shared wrapper: same-origin check, rate limits, error handling that never leaks internals. */
  function endpoint(
    cost: number,
    fn: (request: Request) => Promise<{ body: unknown; status?: number; cookie?: string }>,
  ): Handler {
    return async (request) => {
      const requestId = randomUUID();
      try {
        checkSameOrigin(request, app.env);
        const client = clientKey(request, app.env);
        // Per client first, so one client's refused requests do not drain the shared bucket.
        if (client !== 'direct') limited(limits.perClient.take(client, cost), 'your address');
        limited(limits.global.take('all', cost), 'server');
        const { body, status, cookie } = await fn(request);
        return json(body, status ?? 200, cookie ? { 'set-cookie': cookie } : {});
      } catch (error) {
        if (error instanceof HttpError) {
          return errorResponse(
            {
              error: error.message,
              ...(error.details ? { details: error.details } : {}),
              ...(error.headers['retry-after']
                ? { retryAfterSeconds: Number(error.headers['retry-after']) }
                : {}),
            },
            error.status,
            error.headers,
          );
        }
        // Log the details here; the client only learns that something went wrong.
        console.error(`[${requestId}]`, error);
        return errorResponse({ error: 'Internal error.', requestId }, 500);
      }
    };
  }

  /** Find the caller's workspace from its cookie, or make one. */
  function workspaceFor(request: Request): { ws: Workspace; cookie?: string } {
    const id = readCookie(request, cookieName(config.secureCookies));
    if (id && isSessionId(id)) {
      const ws = registry.get(id);
      if (ws) return { ws };
    }
    const client = clientKey(request, app.env);
    limited(limits.newSessionPerClient.take(client), 'new workspaces');
    limited(limits.newSessionGlobal.take('all'), 'new workspaces');
    const ws = registry.create();
    return { ws, cookie: sessionCookie(ws.id, config.secureCookies) };
  }

  function withWorkspace(
    cost: number,
    fn: (
      ctx: Ctx,
    ) => Promise<{ body: unknown; status?: number }> | { body: unknown; status?: number },
    countsAsOp = true,
  ): Handler {
    return endpoint(cost, async (request) => {
      const { ws, cookie } = workspaceFor(request);
      limited(bucketFor(ws).take(ws.id, cost), 'this workspace');
      if (countsAsOp) {
        const maxOps = maxOpsFor(ws);
        if (ws.ops >= maxOps) {
          throw new HttpError(
            409,
            `This workspace has reached its limit of ${maxOps} actions. Reset it to continue.`,
          );
        }
        ws.ops++;
      }
      const out = await fn({ request, ws });
      return { ...out, ...(cookie ? { cookie } : {}) };
    });
  }

  function workspaceDto(ws: Workspace): WorkspaceDTO {
    const p = ws.engine.policy;
    return {
      policyText: ws.policyText,
      policy: {
        agentId: p.agentId,
        agentAddress: p.agentAddress,
        chainIds: [...p.chainIds],
        mode: p.mode,
        version: ws.engine.policyVersion,
        simulationEnabled: p.simulation.enabled,
        tokens: p.tokens.map((t) => ({
          address: t.address,
          symbol: t.symbol,
          decimals: t.decimals,
        })),
      },
      simulation: app.simulation.status(),
      idleMinutes: Math.round(config.idleMs / 60_000),
      ops: ws.ops,
      maxOps: maxOpsFor(ws),
    };
  }

  const getWorkspace = withWorkspace(1, ({ ws }) => ({ body: workspaceDto(ws) }), false);

  const resetWorkspace = withWorkspace(
    5,
    ({ ws }) => ({ body: workspaceDto(registry.reset(ws.id)) }),
    false,
  );

  const scanText = withWorkspace(1, async ({ request, ws }) => {
    const input = parse(scanBody, await readJson(request, LIMITS.bodyBytes));
    const result = input.useSession
      ? ws.scanSession.scan(input.text, input.source)
      : scan(input.text);
    return { body: scanToDto(result, input.source, input.useSession) };
  });

  const setPolicy = withWorkspace(1, async ({ request, ws }) => {
    const input = parse(policyBody, await readJson(request, LIMITS.bodyBytes));
    let result: PolicyResultDTO;
    try {
      const loaded = loadPolicyText(input.policyText);
      if (input.apply) registry.setPolicy(ws, input.policyText, loaded);
      result = { ok: true, applied: input.apply, errors: [], version: loaded.version };
    } catch (error) {
      if (error instanceof SyntaxError) {
        result = { ok: false, applied: false, errors: [`Not valid JSON: ${error.message}`] };
      } else if (error instanceof PolicyError) {
        result = {
          ok: false,
          applied: false,
          errors: error.issues.length ? error.issues : [error.message],
        };
      } else {
        throw error;
      }
    }
    return { body: result, status: result.ok ? 200 : 422 };
  });

  const recordUntrusted = withWorkspace(1, async ({ request, ws }) => {
    const input = parse(untrustedBody, await readJson(request, LIMITS.bodyBytes));
    const result = ws.scanSession.scan(input.text, input.source);
    let recorded: UntrustedResultDTO['recorded'];
    try {
      recorded = ws.engine.recordUntrustedInput(input.text, input.source, result.report);
    } catch (error) {
      if (error instanceof RangeError || error instanceof TypeError) {
        throw new HttpError(400, `The engine refused this input: ${error.message}`);
      }
      throw error;
    }
    const body: UntrustedResultDTO = { recorded, scan: scanToDto(result, input.source, true) };
    return { body };
  });

  const checkIntent = withWorkspace(1, async ({ request, ws }) => {
    const input = parse(checkBody, await readJson(request, LIMITS.bodyBytes));
    if (input.simulate) {
      // Simulating costs far more than judging calldata, so it draws more from the buckets.
      limited(bucketFor(ws).take(ws.id, 4), 'this workspace');
      limited(limits.global.take('all', 4), 'server');
    }
    const policy = ws.engine.policy;
    const intent = {
      chainId: policy.chainIds[0],
      from: policy.agentAddress,
      to: input.to === null || input.to === '' ? null : input.to,
      value: input.value === '' ? '0' : input.value,
      data: input.data === '' ? '0x' : input.data,
      ...(input.reason ? { reason: input.reason } : {}),
      ...(input.token ? { token: input.token } : {}),
      ...(input.amount ? { amount: input.amount } : {}),
    };
    let decision: Decision;
    if (input.simulate) {
      const engine = ws.engine;
      try {
        decision = await app.simulation.run((simulator) =>
          new Firewall({ engine, simulator }).check(intent),
        );
      } catch (error) {
        if (error instanceof SimulationUnavailable) throw new HttpError(409, error.message);
        if (error instanceof SimulationBusy) throw new HttpError(503, error.message);
        throw error;
      }
    } else {
      decision = ws.engine.evaluate(intent);
    }
    if (decision.seq !== null && decision.card) {
      registry.rememberCard(ws, decision.seq, decision.card);
    }
    return { body: decisionToDto(decision, input.simulate) };
  });

  const listApprovals = withWorkspace(
    1,
    ({ ws }) => {
      const agentId = ws.engine.policy.agentId;
      const entries = ws.store.listLog(agentId, LOG_LIMIT);
      const now = Date.now();
      const pending: PendingDTO[] = [];
      for (const e of entries) {
        if (e.kind !== 'decision') continue;
        const body = JSON.parse(e.body) as {
          verdict: string;
          mode: string;
          policyVersion: string;
          reasons: ReasonDTO[];
          intent: { to?: string | null; value?: string; data?: string; reason?: string };
        };
        if (body.verdict !== 'needs_approval' || body.mode !== 'enforce') continue;
        if (ws.store.getApproval(e.seq)) continue;
        pending.push({
          seq: e.seq,
          ts: e.ts,
          intentHash: e.intentHash,
          intent: {
            to: body.intent.to ?? null,
            value: String(body.intent.value ?? '0'),
            data: String(body.intent.data ?? '0x').slice(0, 1024),
            reason: body.intent.reason ?? null,
          },
          reasons: body.reasons,
          card: cardToDto(ws.cards.get(e.seq) ?? null),
          expired: now - e.ts > APPROVAL_WINDOW_MS,
          policyChanged: body.policyVersion !== ws.engine.policyVersion,
        });
      }
      const body: ApprovalsDTO = { agentId, pending, log: entries.map(logEntryToDto) };
      return { body };
    },
    false,
  );

  const resolve = withWorkspace(1, async ({ request, ws }) => {
    const input = parse(approveBody, await readJson(request, LIMITS.bodyBytes));
    try {
      const result: ResolveDTO = ws.engine.resolveApproval(input.seq, {
        approved: input.approved,
        approver: APPROVER,
      });
      return { body: result };
    } catch (error) {
      if (error instanceof ApprovalError) {
        throw new HttpError(error.code === 'NOT_FOUND' ? 404 : 409, error.message, [error.code]);
      }
      throw error;
    }
  });

  const verifyLog = withWorkspace(1, ({ ws }) => {
    const body: VerifyDTO = ws.store.verifyLog();
    return { body };
  });

  /* ---------- Holder access ---------- */

  function holderDto(ws: Workspace): HolderDTO {
    const { token } = holders;
    const holder = holders.current(ws.access);
    return {
      token: {
        symbol: token.symbol,
        address: token.address,
        chainId: token.chainId,
        chainName: token.chainName,
        min: holders.amount(token.minBalance),
      },
      holder: holder
        ? {
            address: holder.address,
            balance: holders.amount(holder.balance),
            since: holder.since,
            checkedAt: holder.checkedAt,
          }
        : null,
      // Kept beside the buckets in app.ts: 1 and 4 tokens a second.
      limits: {
        free: { perMinute: 60, burst: 60, actions: config.maxOpsPerWorkspace },
        holder: { perMinute: 240, burst: 240, actions: config.maxOpsPerHolder },
      },
      feed: config.feed,
    };
  }

  /** The name the visitor sees in the address bar, for the message their wallet shows. */
  function hostOf(request: Request): string {
    const forwarded =
      app.env['ACCUARD_WEB_TRUST_PROXY'] === '1' ? request.headers.get('x-forwarded-host') : null;
    const host = forwarded ?? request.headers.get('host') ?? '';
    return /^[a-zA-Z0-9.:-]{1,255}$/.test(host) ? host : 'This app';
  }

  const holderStatus = withWorkspace(1, ({ ws }) => ({ body: holderDto(ws) }), false);

  const holderChallenge = withWorkspace(
    1,
    async ({ request, ws }) => {
      const input = parse(challengeBody, await readJson(request, LIMITS.bodyBytes));
      const challenge = holders.challenge(ws.access, getAddress(input.address), hostOf(request));
      const body: ChallengeDTO = { message: challenge.message, expires: challenge.expires };
      return { body };
    },
    false,
  );

  // Reads the chain twice, so it draws more from the buckets than a page load does.
  const holderVerify = withWorkspace(
    5,
    async ({ request, ws }) => {
      const input = parse(holderVerifyBody, await readJson(request, LIMITS.bodyBytes));
      try {
        await holders.verify(ws.access, getAddress(input.address), input.signature as Hex);
      } catch (error) {
        if (error instanceof HolderError) {
          const status = error.code === 'CHAIN' ? 503 : error.code === 'TOO_LITTLE' ? 403 : 400;
          throw new HttpError(status, error.message, [error.code]);
        }
        throw error;
      }
      return { body: holderDto(ws) };
    },
    false,
  );

  const holderLeave = withWorkspace(
    1,
    ({ ws }) => {
      holders.leave(ws.access);
      return { body: holderDto(ws) };
    },
    false,
  );

  function requireHolder(ws: Workspace, what: string): Holder {
    const holder = holders.current(ws.access);
    if (!holder) {
      throw new HttpError(
        403,
        `${what} is for ${holders.token.symbol} holders. Connect a wallet that holds ${holders.amount(holders.token.minBalance)} or more.`,
        ['HOLDERS_ONLY'],
      );
    }
    return holder;
  }

  /** The whole audit log with the result of checking its hash chain, for a holder to keep. */
  const exportLog = withWorkspace(
    5,
    ({ ws }) => {
      requireHolder(ws, 'Exporting the audit log');
      const agentId = ws.engine.policy.agentId;
      const body: LogExportDTO = {
        agentId,
        exportedAt: new Date().toISOString(),
        chain: ws.store.verifyLog(),
        // Newest first from the store; an export reads better oldest first.
        entries: ws.store.listLog(agentId, EXPORT_LIMIT).map(logEntryToDto).reverse(),
      };
      return { body };
    },
    false,
  );

  /** Policy templates. Everyone sees what they are; a holder gets them written for their policy. */
  const templates = withWorkspace(
    1,
    ({ ws }) => {
      const holder = holders.current(ws.access) !== null;
      const body: TemplatesDTO = {
        holder,
        templates: holder ? templatesFor(ws.policyText) : templateList(),
      };
      return { body };
    },
    false,
  );

  /* ---------- Beta packs ---------- */

  function packsDto(ws: Workspace): PacksDTO {
    const holder = holders.current(ws.access) !== null;
    const list = ws.packs.threatList;
    return {
      holder,
      packs: [
        {
          id: 'threat-list',
          title: 'Threat list',
          what: 'The threat-feed rule, fed with your own list. A transaction that pays, calls or moves tokens to a listed address is blocked, whatever the rest of the policy says.',
          stage: 'Beta. The rule is not in a released package yet.',
          // A workspace that stopped being a holder's keeps its list, switched off.
          on: holder && list.on,
          addresses: holder ? list.addresses : [],
          max: THREAT_LIST_MAX,
        },
      ],
    };
  }

  /** Everyone sees which packs exist; only a holder's workspace can turn one on. */
  const packs = withWorkspace(1, ({ ws }) => ({ body: packsDto(ws) }), false);

  const setPack = withWorkspace(
    1,
    async ({ request, ws }) => {
      const input = parse(packBody, await readJson(request, LIMITS.bodyBytes));
      requireHolder(ws, 'Beta packs');
      ws.packs.threatList = {
        on: input.on,
        addresses: [...new Set(input.addresses.map((a) => a.toLowerCase()))],
      };
      return { body: packsDto(ws) };
    },
    false,
  );

  /* ---------- Agent registry ---------- */

  /** How many listings one answer carries. A single agent is looked up with ?agent=. */
  const REGISTRY_PAGE = 200;

  function registryFailure(error: unknown): never {
    if (error instanceof RegistryError) {
      const status = {
        STARTING: 503,
        CHAIN: 503,
        TAKEN: 409,
        TOO_MANY: 409,
        FULL: 409,
        NOT_FOUND: 404,
        NOT_YOURS: 403,
        NO_CHALLENGE: 400,
        EXPIRED: 400,
        BAD_SIGNATURE: 400,
      }[error.code];
      throw new HttpError(status, error.message, [error.code]);
    }
    throw error;
  }

  function registryDto(ws: Workspace, request: Request): RegistryDTO {
    const { token } = holders;
    const asked = new URL(request.url).searchParams.get('agent');
    let listings: Listing[];
    try {
      if (asked === null) listings = agents.list(REGISTRY_PAGE);
      else {
        const one = /^0x[0-9a-fA-F]{40}$/.test(asked) ? agents.get(asked) : undefined;
        listings = one ? [one] : [];
      }
    } catch (error) {
      registryFailure(error);
    }
    // Stale balances are read again in the background and show on a later request.
    agents.refresh(listings);
    return {
      token: {
        symbol: token.symbol,
        min: holders.amount(token.minBalance),
        chainName: token.chainName,
      },
      total: agents.size,
      maxPerOwner: agents.options.maxPerOwner,
      owner: holders.current(ws.access)?.address ?? null,
      listings: listings.map((l) => ({
        agent: l.agent,
        name: l.name,
        owner: l.owner,
        listedAt: l.listedAt,
        status: agents.status(l),
        ...(asked === null ? {} : { proof: { message: l.message, signature: l.signature } }),
      })),
    };
  }

  /** The public list. Anyone may read it. */
  const registryList = withWorkspace(
    1,
    ({ ws, request }) => ({ body: registryDto(ws, request) }),
    false,
  );

  const registryChallenge = withWorkspace(
    1,
    async ({ request, ws }) => {
      const input = parse(listingBody, await readJson(request, LIMITS.bodyBytes));
      const holder = requireHolder(ws, 'Listing an agent');
      try {
        ws.listing = agents.challenge(
          holder.address,
          getAddress(input.agent),
          input.name,
          hostOf(request),
        );
      } catch (error) {
        registryFailure(error);
      }
      const body: ChallengeDTO = { message: ws.listing.message, expires: ws.listing.expires };
      return { body };
    },
    false,
  );

  // Checks a signature, which for a contract wallet reads the chain.
  const registryAdd = withWorkspace(
    5,
    async ({ request, ws }) => {
      const input = parse(listingSignBody, await readJson(request, LIMITS.bodyBytes));
      const holder = requireHolder(ws, 'Listing an agent');
      const challenge = ws.listing;
      ws.listing = null; // used up either way
      try {
        await agents.add(challenge, holder.address, input.signature as Hex);
      } catch (error) {
        registryFailure(error);
      }
      return { body: registryDto(ws, new Request(new URL('/api/registry', request.url))) };
    },
    false,
  );

  const registryRemove = withWorkspace(
    1,
    async ({ request, ws }) => {
      const input = parse(listingRemoveBody, await readJson(request, LIMITS.bodyBytes));
      const holder = requireHolder(ws, 'Removing a listing');
      try {
        agents.remove(getAddress(input.agent) as Address, holder.address);
      } catch (error) {
        registryFailure(error);
      }
      return { body: registryDto(ws, new Request(new URL('/api/registry', request.url))) };
    },
    false,
  );

  /* ---------- State, for whatever runs this server ---------- */

  /** The kept state is larger than any form. */
  const STATE_BYTES = 4 * 1024 * 1024;

  /**
   * Read (GET) or load (POST) what must outlive a restart. Not for browsers: it exists only when
   * ACCUARD_WEB_INTERNAL_TOKEN is set, answers only to that token, and must not be reachable
   * from outside (the Worker in front refuses the path). Anything else is a plain 404.
   */
  /** True when the request carries the secret of the internal endpoints. */
  function isInternal(request: Request): boolean {
    const token = app.internalToken;
    if (token === null) return false;
    const given = Buffer.from(request.headers.get('x-accuard-internal-token') ?? '');
    const wanted = Buffer.from(token);
    return given.length === wanted.length && timingSafeEqual(given, wanted);
  }

  /*
   * A wallet's token balance, for the services that run beside this server (the dashboard and
   * the threat feed). They cannot read the chain reliably themselves: the public RPC limits the
   * shared addresses they call from. Internal, like the state endpoints.
   */
  const internalBalance: Handler = async (request) => {
    if (!isInternal(request)) return errorResponse({ error: 'Not found.' }, 404);
    const owner = new URL(request.url).searchParams.get('owner') ?? '';
    if (!isAddress(owner)) return errorResponse({ error: 'owner is not an address.' }, 400);
    try {
      const balance = await app.chain.balanceOf(getAddress(owner));
      return json({ owner: getAddress(owner), balance: balance.toString() });
    } catch {
      return errorResponse({ error: 'The chain could not be read.' }, 502);
    }
  };

  const internalState: Handler = async (request) => {
    const notFound = () => errorResponse({ error: 'Not found.' }, 404);
    const token = app.internalToken;
    if (token === null) return notFound();
    const given = Buffer.from(request.headers.get('x-accuard-internal-token') ?? '');
    const wanted = Buffer.from(token);
    if (given.length !== wanted.length || !timingSafeEqual(given, wanted)) return notFound();
    try {
      if (request.method === 'GET') {
        // Before the kept copy is loaded there is nothing worth saving over it.
        if (!agents.ready) return errorResponse({ error: 'Not loaded yet.' }, 409);
        return json({ version: 1, registry: agents.dump() });
      }
      const input = parse(stateBody, await readJson(request, STATE_BYTES));
      const loaded = agents.load(
        input.registry.map((l) => ({
          ...l,
          agent: getAddress(l.agent),
          owner: getAddress(l.owner),
          signature: l.signature as Hex,
        })),
      );
      return json({ loaded, listings: agents.size });
    } catch (error) {
      if (error instanceof HttpError) {
        return errorResponse({ error: error.message }, error.status);
      }
      console.error('[state]', error);
      return errorResponse({ error: 'Internal error.' }, 500);
    }
  };

  /*
   * The holder dashboard. Its callers carry a signed key, not this site's cookie: agents'
   * firewalls call it from servers, so there is no same-origin check and no workspace. The
   * address limits still apply before any signature is checked.
   */
  const dashboard: Handler = async (request) => {
    try {
      const client = clientKey(request, app.env);
      if (client !== 'direct') limited(limits.perClient.take(client, 1), 'your address');
      limited(limits.global.take('all', 1), 'server');
    } catch (error) {
      if (error instanceof HttpError) {
        return errorResponse({ error: error.message }, error.status, error.headers);
      }
      throw error;
    }
    try {
      return await app.dashboard.fetch(request);
    } catch (error) {
      const requestId = randomUUID();
      console.error(`[${requestId}]`, error);
      return errorResponse({ error: 'Internal error.', requestId }, 500);
    }
  };

  const bench = endpoint(5, async () => {
    // The benchmark is deterministic, so one run per process is enough.
    if (!app.benchCache) {
      const started = performance.now();
      const result = runBench();
      app.benchCache = benchToDto(result, TARGETS, Math.round(performance.now() - started));
    }
    return { body: app.benchCache };
  });

  return {
    getWorkspace,
    resetWorkspace,
    scanText,
    setPolicy,
    recordUntrusted,
    checkIntent,
    listApprovals,
    resolve,
    verifyLog,
    bench,
    holderStatus,
    holderChallenge,
    holderVerify,
    holderLeave,
    exportLog,
    templates,
    packs,
    setPack,
    registryList,
    registryChallenge,
    registryAdd,
    registryRemove,
    internalState,
    internalBalance,
    dashboard,
  };
}

export type Handlers = ReturnType<typeof makeHandlers>;
