# @accuard/sdk

**A firewall between an AI agent and its wallet.** The agent gets `send`, never the key. Accuard
checks every transaction against the owner's policy, traces where its recipient and amount came
from, simulates it on a private fork, and only then signs. Each transaction gets one of three
answers: **allow**, **needs approval** or **block**.

Built for [Robinhood Chain](https://docs.robinhood.com/chain/). Pre-release: do not protect real
funds with it yet.

```bash
npm install @accuard/sdk viem
```

Node 24 or later.

## Use it

```ts
import { Accuard, startAnvil } from '@accuard/sdk';
import { privateKeyToAccount } from 'viem/accounts';

const rpcUrl = 'https://rpc.testnet.chain.robinhood.com';
const fork = await startAnvil({ forkUrl: rpcUrl }); // private copy of the chain, for simulation

const accuard = await Accuard.create({
  policy: 'policy.json', // the owner's rules: tokens, limits, trusted addresses
  store: 'accuard.db', // limits, taint and the audit log
  rpcUrl,
  forkRpcUrl: fork.url,
  account: privateKeyToAccount(process.env.AGENT_KEY as `0x${string}`), // Accuard holds the key
});

// Everything the agent reads from outside goes through read() first.
await accuard.read(postText, 'x.com/@someone');

// The agent's only way to pay.
const result = await accuard.send({
  chainId: 46630,
  from: accuard.agentAddress,
  to: usdc,
  value: '0',
  data: transferCalldata,
  reason: 'Pay the invoice from the owner',
});
// result.status: 'sent' | 'needs_approval' | 'blocked' | 'failed'
```

Start your policy from `@accuard/policy/policy.example.json`.

## More than one RPC

A public RPC limits how often it may be asked and answers 429 past that. `rpcUrl`, `forkUrl` and
`marketRpcUrl` each take one URL or a list. With a list, a request goes to the first and to the
next only when that one fails or refuses, so put your own first:

```ts
const accuard = await Accuard.create({
  policy: 'policy.json',
  store: 'accuard.db',
  rpcUrl: [process.env.MY_RPC_URL!, 'https://rpc.mainnet.chain.robinhood.com'],
});
```

Every RPC in the list sees the agent's reads, and the transactions it sends: list only ones you
would use alone. An RPC URL with a key in it is a secret; keep it out of the repository.

## With an agent framework

`accuardTools(accuard)` gives the model `send_transaction` and `check_transaction` in the Vercel AI
SDK tool shape. `guardTools(tools, accuard)` runs every other tool's output through `read()` and
withholds output that reads as a prompt injection.

```ts
import { accuardTools, guardTools } from '@accuard/sdk';

const tools = guardTools({ ...accuardTools(accuard), ...myTools }, accuard);
```

For Claude Code, Codex, Cursor and other MCP clients, use [`@accuard/mcp`](https://www.npmjs.com/package/@accuard/mcp).

## What else is in it

- `ToolGuard`: pins tool definitions, so a changed or poisoned tool is held until the owner approves it.
- `MemoryGuard`: scans what an agent writes to long-term memory.
- `X402Guard`: limits and checks x402 payments.
- `AccuardClient`: talks to an Accuard HTTP API server, for agents in another process.

## Holder dashboard

A wallet that holds ACRD has a dashboard at app.accuard.sh/dashboard. Make an agent key there and
give it to the firewall; each decision then shows up on the dashboard.

```ts
const accuard = await Accuard.create({
  // …
  dashboard: { key: process.env.ACCUARD_DASHBOARD_KEY! },
});
```

What is sent: the agent's id, the verdict, the codes of the rules that fired, the chain and the
address acted on. Never calldata, amounts or anything the agent read. Reports go out in the
background: they cannot change or delay a decision, and a dashboard that is down costs only the
report. The agent key can add decisions and nothing else.

## Docs

https://accuard.sh/docs/sdk · [Policy file](https://accuard.sh/docs/policy) · [Verdicts and approvals](https://accuard.sh/docs/verdicts)

## Licence

Apache-2.0
