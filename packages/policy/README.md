# @accuard/policy

**The Accuard policy engine.** It decodes a transaction, applies the owner's rules, and decides
**allow**, **needs approval** or **block**, with the reasons in plain words. Every decision goes
to a hash-chained audit log.

Most people want [`@accuard/sdk`](https://www.npmjs.com/package/@accuard/sdk), which wraps this
engine with simulation and signing. Use this package directly to judge transactions without a
wallet.

```bash
npm install @accuard/policy
```

Node 24 or later (it uses `node:sqlite`).

## Use it

```ts
import { PolicyEngine, SqliteStore, loadPolicyFile } from '@accuard/policy';

const engine = new PolicyEngine({
  policy: loadPolicyFile('policy.json'),
  store: new SqliteStore('accuard.db'),
});

const decision = engine.evaluate({
  chainId: 46630,
  from: '0xa11ce00000000000000000000000000000000001',
  to: usdc,
  value: '0',
  data: transferCalldata,
});

decision.decision; // 'allow' | 'needs_approval' | 'block'
decision.reasons; // [{ rule, outcome, code, message }]
```

A policy without simulation is enough to try it; with simulation on, use
[`@accuard/simulator`](https://www.npmjs.com/package/@accuard/simulator) or the SDK.

## What ships with it

- `policy.example.json`: a starting policy. Import it as `@accuard/policy/policy.example.json`.
- `registry/robinhood-mainnet.json`: the signed registry of Robinhood Chain stock tokens.

The rules cover token and address allowlists, per-payment and daily limits, unlimited approvals,
rate limits, new-address delays, untrusted recipients and amounts, what simulation shows, and
stock-token checks (oracle pauses, multiplier changes, fake tickers).

## Docs

[Policy file](https://accuard.sh/docs/policy) · [Rules](https://accuard.sh/docs/rules) · [Verdicts](https://accuard.sh/docs/verdicts)

## Licence

Apache-2.0
