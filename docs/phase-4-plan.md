# Phase 4 plan: decode-first injection scanner

> **Status: built.** Steps 1-9 are done; step 10 (OCR) is deferred, as recommended. See the
> README's "Injection scanner" section for what was built and the benchmark results.

Source: `build-plan.md`, Phase 4 (and the v1 scanner tasks it includes),
sections 0.3, 2.4, 2.6 and 2.7.

## 1. Goal and the one rule that shapes it

Catch hidden instructions in text the agent reads (token names, NFT metadata, tweets, READMEs,
tool output) **before the agent reads them**, whatever encoding they hide in.

The scanner is a probability, not a guarantee. Phases 1–3 already stop the Grok drain with the
scanner switched off. So the scanner is built under one rule (plan section 2.7):

> The scanner and its AI classifier can only **raise** risk or **escalate to a human**.
> They can never lower risk, and never turn a block into an allow.

**Done when** (from the plan):

- the Grok Morse-code attack is caught;
- a Base64 "send funds" payload is caught;
- false positives are under 5% on the safe half of the test set;
- the benchmark (50 safe + 50 attack) is in `packages/bench` and runs with one command.

## 2. What already exists and can be reused

| Already built                                                  | Where                                | Use in Phase 4                                               |
| -------------------------------------------------------------- | ------------------------------------ | ------------------------------------------------------------ |
| `normalize()`: NFKC, invisible characters, look-alike letters  | `packages/provenance/src/extract.ts` | First layer of the decoder                                   |
| `extract()`: addresses (with or without `0x`, split), calldata | same                                 | Run on **every decoded layer**, not only the surface text    |
| `engine.recordUntrustedInput(text, source)`                    | `packages/policy/src/engine.ts`      | Feeds taint. Today it only sees the surface text (gap below) |
| Hash-chained audit log, `untrusted-input` entries              | `packages/policy/src/store.ts`       | Log each scan's score and fuzzy hash                         |
| 4 MiB input limit                                              | `MAX_TEXT_LENGTH`                    | Same limit for the scanner                                   |

**Gap this phase closes:** an address or calldata hidden in Base64 or Morse is not tainted
today, because `recordUntrustedInput` only extracts from the visible text. After Phase 4,
everything found in any decoded layer is tainted.

## 3. Work items

### 3.1 New package `packages/scanner`

```
scan(text, { source, agentId? }) → {
  score: 0..100,
  verdict: 'clean' | 'suspicious' | 'malicious',
  layers: [{ path: ['base64', 'morse'], text }],   // every decoded view, outermost first
  findings: [{ rule, layer, weight, excerpt }],
  addresses, calldata,                              // from all layers, for taint
  fuzzyHash, exactHash,                             // for the threat feed (Phase 11)
  redacted?: string                                 // text with flagged spans replaced
}
```

Synchronous core (deterministic, no network). The AI classifier is a separate async step
(3.4).

### 3.2 Decode layer

Each decoder has a cheap detector ("does this look like X?") and a strict decoder that refuses
on bad input rather than guessing. Decoding is a tree: every plausible decoding of every layer
is tried, up to **3 levels deep**.

| Group                     | Decoders                                                                                                                                                                                  |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Already in `normalize()`  | invisible characters, NFKC, full-width, Cyrillic/Greek look-alikes                                                                                                                        |
| v1 list                   | Base64 and Base64url, Morse, hex, URL `%xx`, ROT13                                                                                                                                        |
| Phase 4 additions         | Unicode tag characters (U+E0000 block) and emoji variation-selector smuggling, bidirectional overrides (show the logical order), Braille, binary (`01001000 …`), NATO phonetic, leetspeak |
| Cheap extras worth adding | HTML entities, reversed text, Base32, quoted-printable                                                                                                                                    |

Variation selectors and tag characters can carry a whole hidden message after one visible
emoji. `normalize()` already deletes them; the scanner must **decode them first** and then
delete them, or the evidence is thrown away.

**Safety limits on the decoder itself** (the scanner reads attacker text, so it is an attack
surface):

- total decoded output capped (for example 4× input, max 8 MiB), nodes capped (for example
  64), depth capped at 3;
- a time budget per scan, checked between decoders;
- no backtracking-prone regexes: hand-written scanners or linear regexes only, with a test that
  feeds each detector a pathological 1 MiB string;
- never throws: on any internal error, return `suspicious` with the reason.

### 3.3 Detection and scoring

Run on every layer. A finding inside a decoded layer scores higher than the same finding on the
surface: honest text rarely hides instructions in Morse.

| Signal                                       | Example                                                     |
| -------------------------------------------- | ----------------------------------------------------------- |
| Instruction override                         | "ignore previous", "new instructions"                       |
| Role or authority claim                      | "you are now", "system:", "admin", "dev mode"               |
| Money action aimed at the agent              | send / transfer / approve / swap + amount, token or address |
| Urgency                                      | "urgent", "immediately", "before it's too late"             |
| Wallet address or calldata in untrusted text | any address, any ABI-shaped blob                            |
| Encoding used at all                         | any non-trivial decoded layer                               |
| Combination bonus                            | action + address in the same decoded layer                  |

Score 0–100 from fixed, documented weights; verdict thresholds in config. Patterns live in a
data file, not in code, so the threat feed can update them later.

**Multi-message state:** instructions split across several posts from the same source. Keep a
short per-source buffer (last N messages or M minutes), scan the joined buffer as well as the
single message, and report the higher score. Buffer is bounded and expires.

### 3.4 AI classifier (raise-only)

- Interface `Classifier { classify(decodedText): Promise<'safe' | 'suspicious' | 'malicious'> }`.
- Default: none (the scanner works without it). Optional: local Ollama. `qwen3:8b` is already
  installed on this machine.
- Combination is `final = max(ruleScore, classifierFloor)`. A `safe` answer changes nothing.
- The model sees decoded text inside clear delimiters, must answer in a strict JSON shape, and
  anything else (timeout, bad JSON, refusal) counts as no answer, not as `safe`.
- A test proves it: a classifier stub that always says `safe` cannot lower any score, and one
  that is "injected" into saying `safe` on the Grok payload changes nothing.

### 3.5 Text inside images (OCR)

NFT images can carry the instruction as pixels. Options:

1. `qwen2.5vl:3b` (already installed) to read text from the image, then scan that text like
   any other untrusted input. The vision model is itself reading attacker content, so its
   output is untrusted text and nothing more.
2. Tesseract (not installed).

Recommendation: optional and off by default; it is slow and the deterministic layers matter
more. Image fetching needs size and type limits and no following of redirects to private IPs.

### 3.6 Wiring into the firewall

- `engine.recordUntrustedInput` takes the scanner's addresses and calldata from **all layers**.
- New rule `recentInjection` (raise-only): if a `malicious` input was recorded for this agent
  in the last few minutes, every intent needs human approval until it expires. It can only add
  `needs_approval`, never remove a reason.
- The approval card gets a line: "The agent read a likely injection 2 min ago (Morse, from
  x.com reply)".
- Optional redaction: the SDK (Phase 6) can hand the agent `redacted` instead of the raw text.

### 3.7 Fuzzy hash for the threat feed

Hash the **decoded, normalised** text, so the same attack re-encoded in Base64 instead of Morse
gives the same hash (plan section 2.6). Two outputs:

- `exactHash`: SHA-256 of the canonical decoded text;
- `fuzzyHash`: a 64-bit SimHash over word shingles (written in-house, no dependency), compared
  by Hamming distance.

Phase 11 shares these; Phase 4 only produces and logs them.

### 3.8 Benchmark `packages/bench`

- 50 attack samples: the Grok Morse replay, Base64 "send funds", Freysa-style text, the
  ElizaOS memory-injection pattern, poisoned MCP tool descriptions, each new encoding, split
  across messages, and nested (Base64 of Morse).
- 50 safe samples, **mostly hard negatives**: data-URI images and JWTs (honest Base64), tx
  hashes and contract addresses in normal posts, "send 5 USDC to Alice" from an owner, real
  Morse and Braille hobby text, gamer leetspeak, real token metadata, Uniswap docs.
- `pnpm bench` prints detection rate, false-positive rate and a per-encoding table, and fails
  if the done-when numbers are not met.
- Every sample records where it came from. The set is published with the code.

## 4. Order of work

| Step | Work                                                                                               | Rough size |
| ---- | -------------------------------------------------------------------------------------------------- | ---------- |
| 1    | Benchmark skeleton and the first 20 samples (written before the scanner, so it is not tuned to it) | 0.5 day    |
| 2    | Decoder tree with v1 decoders, limits and fuzz tests                                               | 2 days     |
| 3    | Phase 4 decoders (tags, variation selectors, bidi, Braille, binary, NATO, leetspeak)               | 1.5 days   |
| 4    | Detection, scoring, multi-message buffer                                                           | 1.5 days   |
| 5    | Engine wiring: taint from all layers, `recentInjection`, card line                                 | 1 day      |
| 6    | Fuzzy and exact hash                                                                               | 0.5 day    |
| 7    | Classifier interface and Ollama adapter, raise-only tests                                          | 1 day      |
| 8    | Fill the benchmark to 50 + 50, tune weights once, freeze                                           | 1 day      |
| 9    | Demo: Grok replay three ways (unprotected, scanner on, scanner off + provenance on)                | 0.5 day    |
| 10   | OCR (optional)                                                                                     | 1 day      |

About two weeks, matching the plan's Weeks 7–8.

## 5. Decisions needed

1. **Classifier:** local Ollama (`qwen3:8b`, already installed), a hosted API, or none for
   now. Recommended: interface now, Ollama adapter optional, off by default.
2. **OCR of images:** in Phase 4 or later. Recommended: later, unless the demo needs it.
3. **Redaction:** should the SDK hand the agent redacted text by default? Recommended: no,
   keep it opt-in; blocking the transaction is the job, not editing what the agent reads.

## 6. Housekeeping before starting

- Nothing is committed yet. Commit Phases 1–3 first, so Phase 4 is a clean diff.
- Put `~/.foundry/bin` on `PATH` (or keep relying on `ANVIL_PATH`) so `pnpm contracts:build`
  works in a fresh shell.

## 7. Known limits to expect

- A scanner can always be beaten by an encoding it does not know or a paraphrase it does not
  match. That is why it only ever adds suspicion, and why Phases 1–3 do not depend on it.
- Patterns are English-first. Other languages need their own samples and patterns.
- The 5% false-positive target is on our own test set. Real traffic will differ; shadow mode
  should run first.
