# Phase 6 plan: SDK and agent integration

Status: built (2026-12-16). Steps 1-8 done; the testnet run of the demo waits for a funded test key.

**Goal:** an agent developer plugs Accuard in with a few lines, and the agent can then only
reach its wallet through the firewall.

**Done when:** a demo agent runs end to end through the SDK only: it reads hostile text, tries
to pay an attacker, is stopped, and makes an honest trade that goes through. Locally on anvil
always; on Robinhood Chain testnet when a funded test key is supplied.

## Steps

1. **`packages/sdk`, in-process client.** `Accuard.create({...})` builds the engine, store,
   simulator, market reader and scanner from one options object.
   - `read(text, source)`: scan plus provenance. Call it on everything the agent reads from
     outside.
   - `check(intent)`: the decision, nothing sent.
   - `send(intent)`: check, then sign and broadcast **exactly** the checked fields (chain, from,
     to, value, data) only on `allow`. On `needs_approval` it returns a pending ticket.
   - `approve(seq, approver)` / `reject(...)` and `sendApproved(seq)`: executes an approved
     decision once; a second call is refused.
   - The wallet key never reaches the agent: the SDK owns the signer.
2. **Tool guard** (MCP tool poisoning, rug pulls): pin a hash of each tool's name, description
   and parameter schema when the owner approves it; scan descriptions with the decode-first
   scanner; a tool whose definition changes is disabled until re-approved.
3. **Memory guard:** scan before anything is written to the agent's long-term memory; refuse
   malicious text, mark suspicious text, and record what was refused.
4. **x402 payment guard** (spec v1 and v2): per-request cap, per-domain daily cap, the signed
   authorization must equal the quoted requirement (amount, asset, payTo, network), short
   validity window, only listed assets and networks, and a SIWX sign-in challenge must name the
   origin that asked for payment.
5. **Remote mode:** `apps/api` HTTP server (`/v1/scan`, `/v1/check`, `/v1/send`,
   `/v1/approvals/:seq`, `/v1/logs`) with an API key per agent (stored hashed, compared in
   constant time), and `AccuardClient` in the SDK with the same methods.
6. **Framework adapter:** tools in the Vercel AI SDK shape (`description`, `inputSchema`,
   `execute`) plus a wrapper that runs every other tool's output through `read`.
7. **Demo agent** in `demo/agent.ts`, scripted (no LLM needed), on anvil; testnet with
   `ACCUARD_TESTNET_KEY`.
8. README quick start.

## Deferred

- Robinhood's agent MCP service as an example integration: only if its terms allow; not
  checked yet.
- Claude Agent SDK and elizaOS adapters: after the Vercel shape settles.
