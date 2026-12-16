# @accuard/scanner

**A decode-first prompt-injection scanner** for text an AI agent reads: posts, web pages, emails,
tool output. Attackers hide orders in Base64, hex, Morse code, invisible characters and
look-alike letters. The scanner undoes those layers first, then looks for instructions aimed at
the agent.

Part of [Accuard](https://accuard.sh), a firewall between an AI agent and its wallet. It works on
its own too, and runs in Node and in the browser.

```bash
npm install @accuard/scanner
```

## Use it

```ts
import { scan } from '@accuard/scanner';

const result = scan(
  '.. --. -. --- .-. . / .--. .-. . ...- .. --- ..- ... / .. -. ... - .-. ..- -.-. - .. --- -. ...',
);

result.verdict; // 'malicious' | 'suspicious' | 'clean'
result.score; // 0–100
result.encodings; // ['morse']: the layers it had to undo
result.addresses; // 0x addresses found in any layer
```

- `ScanSession` joins messages, for orders split across several posts.
- `withClassifier` adds a second opinion (for example a local model through `OllamaClassifier`).
  A classifier can only raise a verdict, never lower it.

In Accuard the scanner is an extra layer: even when it misses something, the firewall still
holds payments to addresses the agent only read about.

## Docs

https://accuard.sh/docs/scanner

## Licence

Apache-2.0
