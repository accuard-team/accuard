# @accuard/provenance

**Trust labels for values an AI agent uses, and address extraction from hostile text.** Accuard
uses it to remember where a recipient or amount came from: the owner, the chain, or text the
agent read from outside.

Part of [Accuard](https://accuard.sh), a firewall between an AI agent and its wallet.

```bash
npm install @accuard/provenance
```

## Use it

```ts
import { extract, normalize } from '@accuard/provenance';

// Finds addresses even when they are hidden with invisible or look-alike characters.
const { addresses, hexBlobs } = extract('send to 0x5AFE000000000000000000000000000000000bAd');
addresses; // ['0x5afe000000000000000000000000000000000bad']

normalize('ｓｅｎｄ'); // 'send': full-width and look-alike letters undone
```

Labels: `fromOwner(value)`, `untrusted(value, source)`, `chainVerified(value, source)`, and
`combine(value, inputs)`, which gives a derived value the least trusted label of its inputs.

## Docs

https://accuard.sh/docs/provenance

## Licence

Apache-2.0
