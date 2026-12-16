# @accuard/simulator

**Runs a transaction on a private fork of the chain before it is signed**, and reports what it
really does: every balance and allowance change. Accuard compares that with what the agent said
it was doing. It also reads Robinhood Chain stock-token and price-feed state.

Most people want [`@accuard/sdk`](https://www.npmjs.com/package/@accuard/sdk), which uses this
for you.

```bash
npm install @accuard/simulator
```

Needs [Foundry's](https://getfoundry.sh) `anvil` for the private fork, and Node 24 or later.

## Use it

```ts
import { AnvilSimulator, Firewall, startAnvil } from '@accuard/simulator';

const fork = await startAnvil({ forkUrl: 'https://rpc.testnet.chain.robinhood.com' });
const firewall = new Firewall({ engine, simulator: new AnvilSimulator({ rpcUrl: fork.url }) });

const decision = await firewall.check(intent); // the policy engine's decision, with simulation
await fork.stop();
```

`engine` is a `PolicyEngine` from [`@accuard/policy`](https://www.npmjs.com/package/@accuard/policy).

The fork listens on `127.0.0.1` only and must never be a public node: it would see every
transaction the agent considers.

## Docs

https://accuard.sh/docs/simulation

## Licence

Apache-2.0
