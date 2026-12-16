# Site

The marketing site: a single static page. Next.js (static export), Tailwind v4 and GSAP.

```sh
pnpm --filter @accuard/site dev     # http://localhost:3000
pnpm --filter @accuard/site build   # writes apps/site/out, ready for any static host
```

## Where things are

- `lib/content.ts`: every fact and line of copy. The product name is one constant, `brand.name`.
  The audit log rows are the output of `pnpm demo:policy`; the replay is `pnpm demo:grok`. If the
  demos change, change this file to match.
- `app/globals.css`: the design system (tokens, grounds, section box, every component's styles).
- `components/`: one file per section. `Replay.tsx` and `Statement.tsx` hold the two
  scroll-driven moments (GSAP). Section reveals, the four-checks diagram drawing itself and the
  approval's "Will happen" wipe are CSS scroll-driven animations in `app/globals.css`; browsers
  without them show the page still.
- `lib/gate-field.ts` and `components/GateField.tsx`: the hero's WebGL scene, transactions
  flowing to a gate (raw WebGL2, WebGL1 fallback, an SVG picture without either). The web app
  uses the same two files; keep them identical.
- `public/assets/effects`: the engraved-line shader behind the closing section (third-party, MIT).

## Rules the design keeps

- Colour means a verdict: allow, needs approval or block. Nothing else is coloured.
- The mono face is for real data only: addresses, calldata, rule names, Morse.
- Each section fills one screen. The replay sticks for four on wide screens.
- With reduced motion, on phones and without JavaScript, the page reads top to bottom with
  nothing hidden.

## What a visitor can use

- **The audit log** in the hero: click a row, or use the arrow keys, to open that decision.
- **The replay**: scroll through it, and switch a defence off to see the verdict change.
- **The scanner** (`components/Playground.tsx`): the real `@accuard/scanner`, running in the
  browser on whatever the visitor pastes. Nothing is sent anywhere. The package is fetched only
  when the section comes near the screen.
- **Early access** (`components/AccessForm.tsx`): shown when `NEXT_PUBLIC_WAITLIST_ENDPOINT` is
  set at build time to a URL that accepts a JSON POST of `{ email, building }` (Formspree, Basin,
  Getform and similar). Unset, there is no form and the buttons read "Follow on GitHub".

```sh
NEXT_PUBLIC_WAITLIST_ENDPOINT=https://formspree.io/f/your-id pnpm --filter @accuard/site build
```

## Running the scanner in a browser

The scanner uses two Node built-ins: `node:crypto` for SHA-256 and the global `Buffer` for Base64
and hex. `next.config.ts` swaps both for the small stand-ins in `lib/shims` in the browser bundle
only; the scanner package is not changed. That swap is done with webpack, which is why the scripts
run `next dev --webpack` and `next build --webpack`.

Shipping the playground publishes the scanner's code (its decoders and signals) to anyone who
opens the page. Remove `<Playground />` from `app/page.tsx` before deploying if that should stay
private.
