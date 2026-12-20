import { Container } from '@cloudflare/containers';
import { AccuardDashboard, rpcList } from './dashboard.ts';

export { AccuardDashboard };

/** The app's state endpoints (see apps/web/README.md). Never served to the outside. */
const INTERNAL = /^\/api\/internal(\/|$)/;
const STATE_URL = 'http://app/api/internal/state';
const BALANCE_URL = 'http://app/api/internal/balance';
/** Requests that change what must outlive a restart: after one, the state is saved again. */
const KEPT = /^\/api\/registry(\/|$)/;
const EMPTY_STATE = JSON.stringify({ version: 1, registry: [] });
/** How long a stopped container is given before it is started again. */
const RESTART_WAIT_MS = 5000;

const hex = (bytes: Uint8Array) => [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');

/**
 * The Accuard web app (apps/web), running in one container: the Next.js server and anvil.
 * Workspaces live in that server's memory, so every request goes to the same instance.
 *
 * The container forgets everything when it sleeps. What must not be forgotten (the agent
 * registry) is kept here, in this object's storage: the app hands over its state after every
 * change, and gets it back when it starts.
 */
export class AccuardApp extends Container {
  defaultPort = 8080;
  // Sleep after 20 idle minutes. A sleeping app starts again on the next request; workspaces
  // reset when it does, which the app already treats as normal (they expire after 30 minutes).
  sleepAfter = '20m';
  envVars: Record<string, string> = {
    // The Worker in front sets X-Forwarded-Host and X-Forwarded-For itself (below).
    ACCUARD_WEB_TRUST_PROXY: '1',
    ACCUARD_WEB_SITE_URL: 'https://accuard.sh/',
    // The hosted threat feed holders make a key for, and the address that signs its snapshots.
    ACCUARD_WEB_FEED_URL: 'https://feed.accuard.sh',
    ACCUARD_WEB_FEED_PUBLISHER: '0x32082cBc95090A660da4079409De2Aba58b44dB7',
  };

  #token = '';
  /** Whether the running container has been given the kept state. */
  #loaded = false;
  /** Saves run one after another, so the last one stored is the newest. */
  #saving: Promise<void> = Promise.resolve();

  constructor(ctx: DurableObjectState, env: unknown) {
    super(ctx as never, env as never);
    // The deployment's own RPC for the chain, a secret because its URL carries a key. The app
    // tries it before the public one, which limits how often it may be asked, and copies the
    // chain from it for simulation.
    const rpc = rpcList((env as { TOKEN_RPC?: string } | undefined)?.TOKEN_RPC);
    if (rpc.length) {
      this.envVars = {
        ...this.envVars,
        ACCUARD_WEB_TOKEN_RPC: rpc.join(','),
        // The private fork copies the chain from the first one: anvil takes a single URL.
        ACCUARD_WEB_FORK_URL: rpc[0]!,
      };
    }
    // The state endpoints answer only to this secret. It is made here, kept in this object's
    // storage and given to the container when it starts; nothing else ever sees it.
    void ctx.blockConcurrencyWhile(async () => {
      let token = await ctx.storage.get<string>('internal-token');
      if (!token) {
        token = hex(crypto.getRandomValues(new Uint8Array(32)));
        await ctx.storage.put('internal-token', token);
      }
      this.#token = token;
      this.envVars = { ...this.envVars, ACCUARD_WEB_INTERNAL_TOKEN: token };
    });
  }

  // A container that has just started, or stopped, holds nothing yet.
  override onStart(): void {
    this.#loaded = false;
  }

  override onStop(): void {
    this.#loaded = false;
  }

  override async fetch(request: Request): Promise<Response> {
    if (!this.#loaded) await this.#load();
    const response = await super.fetch(request);
    if (request.method === 'POST' && response.ok && KEPT.test(new URL(request.url).pathname)) {
      this.ctx.waitUntil(this.#save());
    }
    return response;
  }

  /**
   * A wallet's token balance in its smallest unit, read by the app in the container. The
   * dashboard and the threat feed ask here: the public RPC refuses most requests made straight
   * from a Worker, whose address is shared with many others.
   */
  async balanceOf(owner: string): Promise<string> {
    if (!/^0x[0-9a-fA-F]{40}$/.test(owner)) throw new Error('owner is not an address');
    if (!this.#loaded) await this.#load();
    const headers = new Headers({ 'x-accuard-internal-token': this.#token });
    const response = await this.containerFetch(
      new Request(`${BALANCE_URL}?owner=${owner}`, { headers }),
      this.defaultPort,
    );
    if (!response.ok) throw new Error(`the app answered ${response.status}`);
    const answer = (await response.json()) as { balance?: unknown };
    if (typeof answer.balance !== 'string' || !/^\d+$/.test(answer.balance)) {
      throw new Error('the app gave no balance');
    }
    return answer.balance;
  }

  #state(init: RequestInit): Request {
    const headers = new Headers(init.headers);
    headers.set('x-accuard-internal-token', this.#token);
    return new Request(STATE_URL, { ...init, headers });
  }

  /**
   * Give the container the kept state. The app takes it only once per start and holds its
   * registry back until it has, so asking again is harmless and a late load loses nothing.
   */
  async #load(): Promise<void> {
    try {
      const kept = (await this.ctx.storage.get<string>('state')) ?? EMPTY_STATE;
      const send = () =>
        this.containerFetch(
          this.#state({
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: kept,
          }),
          this.defaultPort,
        );
      // A container keeps the settings it was started with. When a deploy changes them, the one
      // still running has the old ones: start it again, once. Nothing is lost, the kept state
      // is given back just below.
      const settings = JSON.stringify(
        Object.entries(this.envVars)
          .filter(([name]) => name !== 'ACCUARD_WEB_INTERNAL_TOKEN')
          .sort(([a], [b]) => a.localeCompare(b)),
      );
      // Kept as a digest: a setting may hold a key, and only "did they change" is needed.
      const digest = hex(
        new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(settings))),
      );
      if ((await this.ctx.storage.get<string>('settings')) !== digest) {
        console.warn('settings: changed since the container started; restarting it');
        try {
          await this.stop();
        } catch (error) {
          console.warn('settings: nothing to stop', error);
        }
        await new Promise((resolve) => setTimeout(resolve, RESTART_WAIT_MS));
        await this.ctx.storage.put('settings', digest);
      }
      let response = await send();
      if (response.status === 404) {
        // A container started without this object's secret (by a deploy from before the secret
        // existed) has no state endpoints: it would keep its registry in memory and lose it.
        // Start it again; this time it gets the secret.
        console.warn('state: the container does not know the secret; restarting it');
        await this.stop();
        await new Promise((resolve) => setTimeout(resolve, RESTART_WAIT_MS));
        response = await send();
      }
      if (response.ok) this.#loaded = true;
      else console.error('state: load refused', response.status, await response.text());
    } catch (error) {
      // The next request tries again. Until one succeeds the app's registry answers 503.
      console.error('state: load failed', error);
    }
  }

  #save(): Promise<void> {
    this.#saving = this.#saving.then(async () => {
      try {
        const response = await this.containerFetch(
          this.#state({ method: 'GET' }),
          this.defaultPort,
        );
        // 409: the app has not loaded the kept state yet, so it has nothing newer than it.
        if (!response.ok) {
          if (response.status !== 409) console.error('state: save refused', response.status);
          return;
        }
        await this.ctx.storage.put('state', await response.text());
      } catch (error) {
        console.error('state: save failed', error);
      }
    });
    return this.#saving;
  }
}

/** Balances for the threat feed's Worker, which shows the secret both were deployed with. */
const BALANCE_SERVICE = '/svc/balance';

function sameSecret(a: string, b: string): boolean {
  let diff = a.length ^ b.length;
  for (let i = 0; i < a.length; i++)
    diff |= a.charCodeAt(i) ^ (b.charCodeAt(i % (b.length || 1)) || 0);
  return diff === 0;
}

/** The holder dashboard's API: answered here, by its own object, not by the container. */
const DASHBOARD = /^\/api\/dashboard(\/|$)/;

interface AppExports {
  AccuardApp: DurableObjectNamespace<AccuardApp>;
  AccuardDashboard: DurableObjectNamespace<AccuardDashboard>;
}

export default {
  async fetch(
    request: Request,
    env: { BALANCE_TOKEN?: string },
    ctx: ExecutionContext & { exports: AppExports },
  ) {
    const url = new URL(request.url);
    if (url.protocol === 'http:') {
      url.protocol = 'https:';
      return Response.redirect(url.toString(), 301);
    }
    if (url.pathname === BALANCE_SERVICE) {
      const given = /^Bearer\s+(\S+)$/i.exec(request.headers.get('authorization') ?? '')?.[1];
      const wanted = env.BALANCE_TOKEN ?? '';
      if (wanted.length < 32 || !given || !sameSecret(given, wanted)) {
        return Response.json({ error: 'Not found.' }, { status: 404 });
      }
      try {
        const owner = url.searchParams.get('owner') ?? '';
        const balance = await ctx.exports.AccuardApp.getByName('main').balanceOf(owner);
        return Response.json({ balance }, { headers: { 'cache-control': 'no-store' } });
      } catch (error) {
        console.error('balance service:', error instanceof Error ? error.message : error);
        return Response.json({ error: 'The chain could not be read.' }, { status: 502 });
      }
    }
    // The state endpoints are for the object above, which talks to the container directly.
    if (INTERNAL.test(url.pathname)) {
      return Response.json({ error: 'Not found.' }, { status: 404 });
    }
    // Overwrite, never append: the app trusts these headers, so a visitor must not set them.
    const headers = new Headers(request.headers);
    headers.set('x-forwarded-host', url.host);
    headers.set('x-forwarded-proto', 'https');
    headers.delete('x-accuard-internal-token');
    const ip = request.headers.get('cf-connecting-ip');
    if (ip) headers.set('x-forwarded-for', ip);
    else headers.delete('x-forwarded-for');
    const forwarded = new Request(request, { headers });
    if (DASHBOARD.test(url.pathname)) {
      return ctx.exports.AccuardDashboard.getByName('main').fetch(forwarded);
    }
    return ctx.exports.AccuardApp.getByName('main').fetch(forwarded);
  },
};
