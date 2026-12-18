import 'server-only';
import { randomUUID } from 'node:crypto';
import { TARGETS, runBench } from '@accuard/bench';
import { ApprovalError, PolicyError } from '@accuard/policy';
import type { Decision } from '@accuard/policy';
import { scan } from '@accuard/scanner';
import { Firewall } from '@accuard/simulator';
import { getAddress } from 'viem';
import type { Hex } from 'viem';
import type { z } from 'zod';
import { LIMITS } from '../lib/limits.ts';
import type {
  ApprovalsDTO,
  ChallengeDTO,
  HolderDTO,
  LogExportDTO,
  PacksDTO,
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
import type { TakeResult } from './rateLimit.ts';
import {
  THREAT_LIST_MAX,
  approveBody,
  challengeBody,
  checkBody,
  holderVerifyBody,
  issues,
  packBody,
  policyBody,
  scanBody,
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
  const { registry, limits, config, holders } = app;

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

  function requireHolder(ws: Workspace, what: string): void {
    if (!holders.current(ws.access)) {
      throw new HttpError(
        403,
        `${what} is for ${holders.token.symbol} holders. Connect a wallet that holds ${holders.amount(holders.token.minBalance)} or more.`,
        ['HOLDERS_ONLY'],
      );
    }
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
  };
}

export type Handlers = ReturnType<typeof makeHandlers>;
