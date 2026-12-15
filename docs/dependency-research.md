# Drawlet — Repos and dependencies needed to make the platform fully work

Checked 15 Dec 2026. Repo existence, license and activity were checked against GitHub/npm; chain facts against docs.robinhood.com and live RPC calls. Items marked UNVERIFIED were not confirmed.

## 0. Current state of the codebase

- Built: `packages/policy`, `packages/provenance`, `packages/simulator` (anvil fork sim), `demo`, Foundry mocks.
- Already in use: `viem 2.58.13` (it ships `robinhood` + `robinhoodTestnet` chain defs), `zod`, Node 25.9 (ok, needs ≥24), pnpm 10.
- Foundry is installed at `~/.foundry/bin` (anvil, forge, cast), but that folder is not on PATH. The simulator finds it anyway.
- **Gap:** `contracts/foundry.toml` has `libs = []`. No forge-std / OpenZeppelin / Safe sources are vendored yet.
- The drawlet git repo has **no commits** and no remote yet.

## 1. Chain facts now confirmed (update `packages/policy/src/chains.ts`, which marks them unverified)

|          | Mainnet                                 | Testnet                                        |
| -------- | --------------------------------------- | ---------------------------------------------- |
| Chain ID | 4663 (RPC returned 0x1237)              | 46630 (0xb626)                                 |
| RPC      | https://rpc.mainnet.chain.robinhood.com | https://rpc.testnet.chain.robinhood.com        |
| Explorer | robinhoodchain.blockscout.com           | explorer.testnet.chain.robinhood.com           |
| Faucet   | —                                       | faucet.testnet.chain.robinhood.com (+ Alchemy) |

Deployed on both networks (bytecode checked): Safe 1.4.1 (SafeL2 + ProxyFactory), Permit2 `0x000000000022D473…8BA3`, EntryPoint v0.7/v0.8, MetaMask DelegationManager `0xdb9B…7dB3`, ERC-8004 proxies at the vanity addresses. Uniswap v4 PoolManager `0x8366a39c…0951` and UniversalRouter v2.1.1 `0x88767899…0904` are on 4663. Chainlink feeds have been live on mainnet since 1 Jul 2026 (one per stock token).
Robinhood has **no official GitHub repos** for the chain. docs.robinhood.com is the only official source.

## 2. On-chain (contracts/)

| Need (phase)              | Repo                                                                                                       | License       | Status                 | Pick?                                             |
| ------------------------- | ---------------------------------------------------------------------------------------------------------- | ------------- | ---------------------- | ------------------------------------------------- |
| Build/test/fork (3,10)    | foundry-rs/foundry v1.10.1, foundry-rs/forge-std v1.18.0                                                   | Apache-2.0    | active                 | **Yes**: `forge install foundry-rs/forge-std`     |
| Base contracts (10)       | OpenZeppelin/openzeppelin-contracts v5.7.0                                                                 | MIT           | active                 | **Yes**                                           |
| 7579 modules (10)         | OpenZeppelin/openzeppelin-community-contracts                                                              | MIT           | active, no releases    | **Yes** (Validator/Executor/DelayedExecutor)      |
| Safe guard (10)           | safe-fndn/safe-smart-account v1.5.0 (moved from safe-global)                                               | LGPL-3.0      | active                 | **Yes**: `ITransactionGuard` + `IModuleGuard`     |
| Safe TS tooling (6,10)    | safe-global/safe-core-sdk (protocol-kit v8)                                                                | MIT           | active                 | **Yes**                                           |
| Safe addresses            | safe-global/safe-deployments                                                                               | MIT           | lists 4663/46630       | **Yes**                                           |
| ERC-7710 enforcers (10)   | MetaMask/delegation-framework v1.3.0                                                                       | Apache-2.0    | active, deployed on RH | **Yes**                                           |
| ERC-7715 client           | MetaMask/smart-accounts-kit v38                                                                            | Apache-2.0    | active                 | Later                                             |
| ERC-7579 reference        | erc7579/erc7579-implementation                                                                             | MIT           | barely maintained      | Reference only                                    |
| 7579 test kit             | rhinestonewtf/modulekit                                                                                    | —             | **ARCHIVED**           | Avoid                                             |
| 4337 reference            | eth-infinitism/account-abstraction v0.9                                                                    | GPL-3.0       | ok                     | Interfaces only                                   |
| ERC-8004 (11)             | erc-8004/erc-8004-contracts                                                                                | none detected | Aug 2026               | Yes, but verify the RH bytecode                   |
| Oracles (5)               | smartcontractkit/chainlink-evm                                                                             | MIT           | active                 | **Yes**: AggregatorV3 + sequencer uptime          |
|                           | chainlink-brownie-contracts                                                                                | —             | **ARCHIVED**           | Avoid                                             |
| ERC-8056 multiplier (5)   | EIP-8056 spec (Draft). Community only: Ravenium22/erc8056-toolkit, SolidityDrone/erc-8056-scaling-classes  | MIT           | unaudited              | Read the spec; write our own                      |
| Swap decode (3)           | Uniswap/universal-router 2.3.0, v4-periphery, v4-core, permit2, Uniswap/sdks (sdk-core has ROBINHOOD=4663) | GPL/MIT/BUSL  | active                 | **Yes** for decoding Universal Router `execute()` |
| PQ verifier, Solidity (9) | ZKNoxHQ/ETHDILITHIUM, ZKNoxHQ/ETHFALCON                                                                    | MIT           | active                 | **Yes** (fallback path)                           |
| PQ verifier, Stylus (9)   | OffchainLabs/stylus-sdk-rs v0.10.10 (cargo-stylus now inside; the old repo is archived), nitro-testnode    | Apache/MIT    | active                 | If Stylus works on RH                             |
| PQ references             | multivmlabs/pq-smart-wallet, RaYYeR220/qanary                                                              | none/MIT      | small                  | Study                                             |

## 3. Off-chain (packages/)

| Need (phase)                       | Pick                                                                                                                                 | npm                                     | License           | Notes                                                                                                                                 |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------- | ----------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| PQ signing (9)                     | paulmillr/noble-post-quantum                                                                                                         | @noble/post-quantum 0.8.0               | MIT               | ML-DSA-65. Falcon there is Round 3, **not** FN-DSA (FIPS-206)                                                                         |
| Hybrid classical sig               | noble-curves / noble-hashes                                                                                                          | 2.5.0                                   | MIT               | already pulled in by viem                                                                                                             |
| Transparency log (9)               | **write our own RFC 6962 tree** (~200 lines on noble-hashes)                                                                         | —                                       | —                 | No maintained TS library does consistency proofs. Anchor to sigstore/rekor; transparency-dev/tessera if we need a log server          |
| Calldata decode (3)                | shazow/whatsabi + Sourcify 4byte API                                                                                                 | @shazow/whatsabi 0.30                   | MIT               | openchain / 4byte.directory as fallbacks                                                                                              |
| Simulation (3)                     | foundry anvil (current); evmts/tevm in-process as an option                                                                          | @tevm/node 1.0.0-next                   | MIT               | Tenderly / Alchemy simulateAssetChanges as hosted fallbacks                                                                           |
| Injection classifier (4)           | meta-llama/PurpleLlama, Llama-Prompt-Guard-2-86M                                                                                     | —                                       | Llama license     | Python/ONNX sidecar. Score may only go _up_                                                                                           |
| Unicode smuggling / homoglyphs (4) | **write our own** using Unicode TR39 confusables data                                                                                | —                                       | —                 | npm `confusables` / `unicode-confusables` are stale (2022); ASCII Smuggler is a web tool only                                         |
| OCR (4)                            | naptha/tesseract.js 7.0                                                                                                              | tesseract.js                            | Apache-2.0        |                                                                                                                                       |
| Fuzzy hash (11)                    | trendmicro/tlsh (port), or vendor `tlsh` 1.0.8                                                                                       | tlsh                                    | Apache-2.0        | Skip ssdeep JS (stale, no license)                                                                                                    |
| Avoid                              | protectai/llm-guard (**archived**), protectai/rebuff (**archived**), goat-sdk (weak)                                                 |                                         |                   |                                                                                                                                       |
| MCP proxy (6,8)                    | modelcontextprotocol/typescript-sdk                                                                                                  | @modelcontextprotocol/sdk 1.32          | MIT               |                                                                                                                                       |
| MCP poisoning scan in CI (8)       | snyk/agent-scan (was invariantlabs mcp-scan)                                                                                         | uvx                                     | Apache-2.0        | npm `mcp-scan` is an unrelated package                                                                                                |
| x402 guard (6)                     | x402-foundation/x402 (moved from coinbase)                                                                                           | @x402/fetch, @x402/evm ≥2.23 (now 2.34) | Apache-2.0        | `spendControls` shipped in 2.23. **Expected-amount check is still open upstream** (issue #3866, PR #3920), so we enforce it ourselves |
| Agent adapters (6)                 | vercel/ai 7.x, anthropics/claude-agent-sdk-typescript, then elizaOS/eliza 2.x, coinbase/agentkit 0.10, langchainjs, openai-agents-js |                                         | mostly MIT/Apache | Hook points: tool wrapping / PreToolUse / guardrails                                                                                  |
| Approvals (7)                      | grammyjs/grammY (Telegram), MasterKale/SimpleWebAuthn (hardware-key step-up)                                                         | grammy, @simplewebauthn/*               | MIT               |                                                                                                                                       |
| Benchmark (13)                     | ethz-spylab/agentdojo, google-research/camel-prompt-injection, lakeraai/pint-benchmark                                               | Python                                  | MIT/Apache        |                                                                                                                                       |
| Dashboard (12)                     | Next.js + shadcn/ui                                                                                                                  |                                         |                   | suggestion, not checked                                                                                                               |

## 4. Competitors and references to read first (Phase 0)

| Project                                    | Code                                                                                                                                              | Takeaway                                                                                                                                            |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Griffin                                    | github.com/Griffin-Guards/griffin (MIT, Nov 2026, unaudited)                                                                                      | Safe module with an on-chain charter on RH: caps, allowlists, EIP-712 co-signer. **Closest competitor**: check Permit2 paths and day-boundary edges |
| Agent Wormhole                             | github.com/runningoffcode/agent-wormhole (Apache-2.0), npm `wormhole-x402`                                                                        | Almost all off-chain. Its own docs admit ~71% detection under mutation                                                                              |
| Sherwood                                   | no public repo found                                                                                                                              | Reportedly winding down, which may leave a gap                                                                                                      |
| MetaMask Agent Wallet                      | docs only (`@metamask/agent-wallet`)                                                                                                              | Closed                                                                                                                                              |
| AgentKit PR #1514 (Agenda Financial Guard) | closed, not merged                                                                                                                                | Upstream did not take an advisory-only guard                                                                                                        |
| Kairos (arXiv 2610.18457)                  | no code                                                                                                                                           | Design reference for the reference monitor                                                                                                          |
| Freysa                                     | github.com/0xfreysa/agent (no license)                                                                                                            | Pattern for the bounty agent                                                                                                                        |
| Cairnhood, VAUTH                           | no repos. **vauth.link redirects to an unrelated domain**                                                                                         | Drop from the competitor table                                                                                                                      |
| Robinhood Agentic Trading                  | MCP at agent.robinhood.com/mcp/trading. No SDK or terms found                                                                                     | Check the terms before Phase 6 integration                                                                                                          |
| Pons                                       | No repo. V1 closed; **V2 live** (factory `0x7ed598bc…ec7e`, router `0xe33e9e47…2948`), graduates to Uniswap v4. Docs: docs.ponsfamily.com/docs/v2 | Pons publishes no API; Bitquery GraphQL is third-party                                                                                              |

## 5. Still open / blockers

1. **Stylus on RH:** not in the docs, but the ArbWasm precompiles exist and ArbOS is well past 31. Settle it by deploying a test Stylus contract to 46630.
2. **Chainlink stock-feed addresses** and the exact `oraclePaused()` signature: take them from docs.chain.link/data-feeds/tokenized-equity-feeds/robinhood and a live token on Blockscout.
3. **Canonical stock-token list:** there is no official JSON. docs.robinhood.com/chain/contracts loads its table with JS. Scrape it, then sign our own registry.
4. ERC-8004 bytecode on RH: confirm it is the genuine implementation.
5. Safe v1.5.0 singletons on RH: listed but not checked on-chain (1.4.1 confirmed).
6. No maintained: TS RFC 6962 library, liboqs Node binding, FN-DSA in noble.

## 6. Suggested next commands

```bash
export PATH="$HOME/.foundry/bin:$PATH"
cd drawlet/contracts
forge install foundry-rs/forge-std OpenZeppelin/openzeppelin-contracts \
  safe-fndn/safe-smart-account MetaMask/delegation-framework smartcontractkit/chainlink-evm
# then set libs = ["lib"] in foundry.toml
cd .. && pnpm add -w @noble/post-quantum @shazow/whatsabi   # as each phase needs them
```
