# Web app

A browser front end for the engine in this repository: scan untrusted text, check transactions
against a policy, answer approvals, read and verify the audit log, and run the benchmark.

It is a place to try the engine, not a wallet service. **It never holds private keys, never
signs and never sends a transaction.** The addresses in the default policy are placeholders.

The product name, tagline and links live in [`src/brand.ts`](src/brand.ts); renaming the
product is a change to that file only.

## Pages

| Page                    | Path         | What it does                                                                                                                                                                                                                                                                                                                                                                                                                           |
| ----------------------- | ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Home                    | `/`          | What the firewall is, how a transaction flows through it, what is built and what is planned.                                                                                                                                                                                                                                                                                                                                           |
| Scan text               | `/scan`      | Paste text and a source label. Shows the verdict and score, every finding with its weight, every decoded layer (for example Morse → text), the addresses and calldata found, and the `exactHash` / `fuzzyHash` fingerprints. "Use session" reads the text together with recent messages from the same source (`ScanSession`). Examples load and scan in one click.                                                                     |
| Check a transaction     | `/check`     | 1. A policy editor, preloaded from `packages/policy/policy.example.json` and validated by the engine's own `parsePolicy`. 2. "Record untrusted input": scans the text and calls `engine.recordUntrustedInput(text, source, report)`. 3. A transaction form with a calldata helper (ERC-20 `transfer` / `approve`, or a native transfer, encoded with viem). The result shows the decision, every rule's reasons and the approval card. |
| Approvals and audit log | `/approvals` | Decisions waiting for a human, with approve and reject (`engine.resolveApproval`); the audit log, newest first; "Verify hash chain" (`store.verifyLog()`).                                                                                                                                                                                                                                                                             |
| Benchmark               | `/benchmark` | Runs `runBench()` on the server: detection, false positives, the must-catch samples, and a filterable table of all 100 samples.                                                                                                                                                                                                                                                                                                        |

### Holder access

`/holders` lets a visitor connect a wallet. They sign a one-time line of text (no transaction,
no approval), the server checks the signature and reads the wallet's ACRD balance from Robinhood
Chain, and a wallet with at least `ACCUARD_WEB_HOLDER_MIN` tokens makes the workspace a holder's:
four times the request room (240 a minute against 60), ten times the actions (20,000 against
2,000), the audit log export and the policy templates. **Being a holder never changes a
verdict.** The balance is read again every ten minutes; a wallet that drops below the minimum
goes back to the free limits. Holder access lives with the workspace, in memory.

**Live threat feed.** When a hosted feed is set (`ACCUARD_WEB_FEED_URL`), a connected holder can
make a key for its live channel on the Holders page. The key is the wallet's signature over a
fixed message. It is made in the browser and never sent to this app; the feed checks it and reads
the balance itself. `src/lib/feed-key.ts` must match the feed's edge, and a shared test vector
pins it.

**Beta packs.** A holder's workspace can turn on rules that are not in a released package yet.
The first is the threat list: the engine's `threatFeed` rule, fed with up to 200 addresses the
owner lists. A transaction that pays, calls or moves tokens to one of them is blocked
(`THREAT_FLAGGED`). The list stays in the workspace, is cleared by a reset, and stops applying
when the wallet leaves or drops below the minimum. A pack can stop or hold a transaction, never
let one through.

### Holder dashboard

`/dashboard` shows a holder what the firewalls in front of their agents decided. One wallet, one
dashboard.

- **Keys.** The wallet signs a fixed message; the key is the address, the use, the date and the
  signature (`src/dashboard/key.ts`). Nothing is stored to issue one. An **agent** key (90 days)
  can only add decisions. An **owner** key (one day, made in the browser, kept in the tab's
  session storage) reads, erases and revokes.
- **What an agent sends.** `POST /api/dashboard/events` with `{"events":[…]}`, up to 50 at a
  time. Each has `agent` and `verdict`, and optionally `codes`, `kind`, `chainId`, `to` and `at`.
  Any other field is refused: no calldata, no amounts, no text.
- **What is kept.** The newest 500 decisions of a wallet, for at most 30 days. The owner can erase
  them, and can revoke every agent key signed so far.
- **Holders only.** The wallet's balance is read from the chain (cached ten minutes) for every
  key, so access ends when the wallet drops below the minimum.

The service is written against `Request`, `Response` and a small store (`src/dashboard/core.ts`).
Run on its own, the app keeps the data in memory. The hosted app answers `/api/dashboard` in the
Worker in front of the container, from a Durable Object's SQLite (`deploy/src/dashboard.ts`), so
the data outlives the container's restarts.

| Endpoint                     | Key   | What it does                               |
| ---------------------------- | ----- | ------------------------------------------ |
| `POST /api/dashboard/events` | agent | Add decisions.                             |
| `GET /api/dashboard`         | owner | The summary, the agents, the newest 200.   |
| `POST /api/dashboard/erase`  | owner | Remove every decision kept for the wallet. |
| `POST /api/dashboard/revoke` | owner | Refuse every agent key signed up to now.   |

### Agent registry

`/registry` is a public list of agents. A holder lists an agent's address under a name by signing
a message that names both, with the wallet that holds the token. It is free: no transaction, no
approval, and no tokens are locked. One wallet can list five agents; an agent belongs to the
wallet that listed it first, and only that wallet can rename or remove it. A listing shows as
lapsed while its owner holds less than the minimum. Looking up one agent returns the signed
message and the signature, so anyone can check a listing without trusting this server.

A listing is the owner's statement. The registry does not inspect the agent, its policy or its
keys, and the page says so.

**Keeping the registry.** Workspaces are temporary, the registry is not. The server keeps it in
memory and hands it to whatever runs the server: with `ACCUARD_WEB_INTERNAL_TOKEN` set (32
characters or more), `GET /api/internal/state` returns it and `POST /api/internal/state` loads
it, both only with that token in `x-accuard-internal-token`. Until the kept copy has been loaded
the registry answers 503, so a restart can never replace it with an empty list. Without the
variable those endpoints do not exist and the registry lasts as long as the process.
[`deploy/`](deploy) is how app.accuard.sh does this on Cloudflare: a Worker refuses the state
path from outside, and a Durable Object in front of the container stores the state after every
change and gives it back when the container starts.

Every page has "Reset workspace", which throws away your policy, inputs, decisions and log.

## Running it

From the repository root:

```bash
pnpm install
pnpm web:dev      # development server on http://localhost:3000
pnpm web:build    # production build
pnpm web:start    # serve the production build (PORT=3100 pnpm web:start for another port)
pnpm --filter @accuard/web test
```

Node 24 or newer. Nothing else is needed unless you turn simulation on. The scripts set
`NEXT_TELEMETRY_DISABLED=1`, so Next.js sends no telemetry.

### Environment variables

| Variable                                             | Default                                   | Meaning                                                                                                                                                                                                                                                                                                               |
| ---------------------------------------------------- | ----------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ACCUARD_WEB_SIMULATION`                             | unset (off)                               | `1` offers "simulate on a private fork of Robinhood Chain" on the Check page. Also needs anvil (`$ANVIL_PATH` or `~/.foundry/bin/anvil`); without it the page says why.                                                                                                                                               |
| `ACCUARD_WEB_FORK_URL`                               | `https://rpc.mainnet.chain.robinhood.com` | The chain anvil forks: Robinhood Chain (4663), which is the chain a new workspace's policy is for. Must be `https`. The public RPC limits how often it may be asked, so give your own; a key in the URL is kept out of everything visitors see. Only anvil talks to it; the simulator talks to the fork on 127.0.0.1. |
| `ACCUARD_WEB_SESSION_IDLE_MINUTES`                   | `30`                                      | A workspace unused this long is deleted.                                                                                                                                                                                                                                                                              |
| `ACCUARD_WEB_MAX_SESSIONS`                           | `200`                                     | Most workspaces in memory; the least recently used is dropped first.                                                                                                                                                                                                                                                  |
| `ACCUARD_WEB_TRUST_PROXY`                            | unset                                     | `1` when the app runs behind a reverse proxy you control: the last `X-Forwarded-For` entry becomes the client address for rate limits. Never set it without a proxy.                                                                                                                                                  |
| `ACCUARD_WEB_COOKIE_SECURE`                          | on in production                          | `0` forces a plain cookie (only for production builds served over plain HTTP on a private network); `1` forces `Secure` in development.                                                                                                                                                                               |
| `ACCUARD_WEB_SITE_URL`                               | `http://127.0.0.1:4317/`                  | Where the "Website" link in the header goes: the marketing site's home page. Must be `http` or `https`.                                                                                                                                                                                                               |
| `ACCUARD_WEB_TOKEN_ADDRESS`                          | the ACRD contract                         | The token whose holders get holder access.                                                                                                                                                                                                                                                                            |
| `ACCUARD_WEB_TOKEN_RPC`                              | `https://rpc.mainnet.chain.robinhood.com` | Where the token's balances and contract-wallet signatures are read (Robinhood Chain, chain 4663): one URL, or several separated by commas, tried in that order. The public RPC limits how often it may be asked, so it is always tried last. Must be `https` in production.                                           |
| `ACCUARD_WEB_HOLDER_MIN`                             | `10000`                                   | The least a wallet must hold for holder access, in whole tokens.                                                                                                                                                                                                                                                      |
| `ACCUARD_WEB_FEED_URL`, `ACCUARD_WEB_FEED_PUBLISHER` | unset                                     | The hosted threat feed holders can make a key for: its https origin, and the address that signs its snapshots. Set both or neither. Unset, the Holders page says the feed is not open.                                                                                                                                |
| `ACCUARD_WEB_INTERNAL_TOKEN`                         | unset                                     | Turns on the state endpoints that keep the registry across restarts. 32 characters or more. Never expose `/api/internal/` to the outside.                                                                                                                                                                             |
| `PORT`                                               | `3000`                                    | Port for `next start` / `next dev`.                                                                                                                                                                                                                                                                                   |

## How it is built

- **Next.js App Router, React, TypeScript, Tailwind CSS.** Exact versions, no UI kit, no
  third-party scripts, fonts, analytics or CDNs. Fonts are the system's.
- **The engine packages are compiled by Next** (`transpilePackages`), straight from their `.ts`
  source with `.ts` import extensions. Turbopack resolves those imports and `node:sqlite` without
  any extra configuration; `turbopack.root` points at the monorepo root.
- **All engine work is on the server**, in Route Handlers under `src/app/api/`. Their logic is in
  `src/server/api.ts` as plain `Request → Response` functions, so tests call them directly with
  the real engine. Every module in `src/server/` starts with `import 'server-only'`, and every
  route runs on the Node.js runtime.
- **Pages are thin.** Each page is a server component with a client component that calls the
  API. The page HTML carries no engine data.

### API

All JSON, same origin only. `POST` bodies must be `application/json`.

| Route                          | Does                                                                    |
| ------------------------------ | ----------------------------------------------------------------------- |
| `GET /api/workspace`           | Your workspace: policy text and summary, simulation status. Creates it. |
| `POST /api/workspace/reset`    | Start again with the default policy.                                    |
| `POST /api/scan`               | `{ text, source?, useSession? }` → scan result.                         |
| `POST /api/policy`             | `{ policyText, apply? }` → valid or the engine's errors (422).          |
| `POST /api/untrusted`          | `{ text, source }` → scan, then `recordUntrustedInput`.                 |
| `POST /api/check`              | `{ to, value, data, reason?, token?, amount?, simulate? }` → decision.  |
| `GET /api/approvals`           | Pending approvals and the last 200 log entries.                         |
| `POST /api/approvals`          | `{ seq, approved }` → `resolveApproval`.                                |
| `POST /api/log/verify`         | `store.verifyLog()`.                                                    |
| `GET /api/bench`               | `runBench()`, computed once per process.                                |
| `GET /api/holder`              | The token, the limits, and this workspace's holder if it proved one.    |
| `POST /api/holder/challenge`   | `{ address }` → a one-time message for the wallet to sign.              |
| `POST /api/holder`             | `{ address, signature }` → holder, or why not (403 below the minimum).  |
| `POST /api/holder/leave`       | Forget the wallet.                                                      |
| `GET /api/log/export`          | Holders: the whole audit log, oldest first, with `verifyLog()`.         |
| `GET /api/templates`           | Policy templates; a holder gets each written for its own policy.        |
| `GET /api/registry`            | The agent registry, newest first; `?agent=0x…` looks one up with proof. |
| `POST /api/registry/challenge` | Holders: `{ agent, name }` → a one-time message for the wallet to sign. |
| `POST /api/registry`           | Holders: `{ signature }` → lists the agent.                             |
| `POST /api/registry/remove`    | Holders: `{ agent }` → removes a listing the same wallet made.          |
| `GET /api/packs`               | Beta packs: which exist, and this workspace's settings if a holder's.   |
| `POST /api/packs`              | Holders: `{ id, on, addresses }` turns the threat list on or off.       |

The transaction is always sent from the policy's `agentAddress` on its first chain ID.

## Security model

This is a security product's front end, so it must not be the weak spot.

**Workspaces.** Each browser gets a random 256-bit session id in a cookie that is `HttpOnly`,
`SameSite=Lax`, and in production `Secure` with the `__Host-` prefix. The id selects a workspace
in server memory: its own `PolicyEngine` with `SqliteStore(':memory:')`, its own policy and its
own `ScanSession`. Workspaces cannot see each other's approvals, log or policy (tested). An
unknown or malformed cookie gets a fresh workspace, never someone else's. There is no database
and no account; nothing is written to disk.

**Inputs.** Every request body is read with a hard size cap (256 KiB, enforced while reading),
must be JSON, and is validated with zod (`strictObject`: unknown fields are errors). Field limits:
text 64 KiB (UTF-8 bytes), policy 64 KiB, calldata 32 KiB of hex (32 768 characters including
`0x`), source label 200 characters, reason 2000 characters. Whether the values make sense is left
to the engine, which explains in its own words (an invalid intent is a `block` with
`INVALID_INTENT` reasons).

**Rate limits.** In-memory token buckets: per workspace (60 burst, 1 per second), per client
address behind a trusted proxy (120 burst, 2 per second), across the whole server (600 burst, 20
per second), and for creating workspaces (20 per client, then one every 30 seconds; 100 burst
overall). Simulation costs five tokens. A workspace is capped at 2000 actions; then it must be
reset. Refusals are `429` with `Retry-After`.

**Cross-site requests.** State-changing requests with `Sec-Fetch-Site` other than `same-origin`
or `none`, or with an `Origin` that is not this host, are refused with `403`. With
`SameSite=Lax`, the session cookie is not sent on cross-site `POST`s anyway.

**Headers.** Pages get a Content-Security-Policy with a fresh nonce per request
(`src/proxy.ts`): scripts and styles only from this origin and only with the nonce
(`'strict-dynamic'`), no inline styles, `object-src 'none'`, `base-uri 'none'`,
`frame-ancestors 'none'`. Every page is rendered per request so the nonce is always fresh. API
responses get `default-src 'none'` and `Cache-Control: no-store`. Every response has
`X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `X-Frame-Options: DENY`,
`Cross-Origin-Opener-Policy` and `Cross-Origin-Resource-Policy: same-origin`, a
`Permissions-Policy` that turns off camera, microphone, geolocation, payment, USB and the rest,
and in production `Strict-Transport-Security`. `X-Powered-By` is off.

**The home page's moving background** (`src/lib/gate-field.ts`, `src/components/gate-field.tsx`)
is raw WebGL from the app's own bundle: no library, no request, no inline style. It pauses off
screen and in hidden tabs, draws one still frame with reduced motion, and shows an SVG picture
without WebGL. The marketing site uses the same two files.

**Hostile text.** The scanner's decoded layers are written by attackers. Everything that came
from a user or an attacker is rendered through `SafeText` (`src/components/safe-text.ts`): as
React text (never HTML), with every invisible character replaced by a visible marker such as
`[U+200B ZWSP]`. Bidirectional overrides are replaced too, so they cannot reorder what is shown,
and the text is isolated with `dir="ltr"`. A test renders `<script>`, `<img onerror>`, zero-width,
bidi and tag characters and checks the output. Another test fails if the source uses
`dangerouslySetInnerHTML`, `innerHTML`, `eval` or `new Function`, contains a literal invisible
or bidi character, or loads anything from another origin.

**Errors.** Unexpected errors are logged on the server with a request id; the client gets
`{"error": "Internal error.", "requestId": "..."}` and nothing else. Error pages show no message
or stack.

**Simulation.** Off by default. When on, one anvil fork per server process is started on first
use (20 s limit), warmed up once (30 s limit), and listens on 127.0.0.1 only. Each simulation has
a 5 s limit and at most two run at once. If the fork fails to start, the page says so and it is
retried after a minute. The simulator never sends a transaction to the public RPC.

## Limits and known gaps

- **One process, memory only.** Workspaces, rate limits and the fork live in one Node process.
  Restarting the server deletes every workspace. Running several instances needs sticky sessions
  and per-instance limits; a shared store is future work.
- **Client address.** Route Handlers cannot see the peer address, so without
  `ACCUARD_WEB_TRUST_PROXY=1` behind a proxy, every client shares the server-wide buckets. One
  abusive client can then slow everyone down, though it cannot read or change their workspaces.
- **Session ids are bearer tokens.** Anyone who has the cookie has the workspace. There are no
  accounts; this is a demo, not a place for real policies.
- **The approver is always `workspace-owner`.** Whoever holds the session approves. Real approval
  (Phase 7) needs authentication.
- **Simulation on a fork of Robinhood Chain.** The default policy's token addresses are
  placeholders with no code on the chain, so a simulated transfer shows "No balance or allowance
  changes". Use real token addresses in your policy to see real effects. To fork another chain
  (the testnet, say), set `ACCUARD_WEB_FORK_URL` and change `chainIds` in the workspace's policy
  to match: the simulator refuses an intent for a chain it is not running. The first simulation
  after a start takes several seconds (it starts the fork).
- **`next build` warning.** Turbopack warns that `packages/simulator/src/anvil.ts` checks file
  paths built at run time (`existsSync` on `$ANVIL_PATH`), which makes file tracing include the
  whole project. It only matters for `output: "standalone"` deployments, which this app does not
  use.
- **Benchmark numbers** are from a small set used during development. See the root README.
