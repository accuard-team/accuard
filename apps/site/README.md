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
  scroll-driven moments; nothing else moves because the page scrolled.
- `public/assets/effects`: the engraved-line shader behind the closing section (third-party, MIT).

## Rules the design keeps

- Colour means a verdict: allow, needs approval or block. Nothing else is coloured.
- The mono face is for real data only: addresses, calldata, rule names, Morse.
- Each section fills one screen. The replay sticks for four on wide screens.
- With reduced motion, on phones and without JavaScript, the page reads top to bottom with
  nothing hidden.
- `NEXT_PUBLIC_WAITLIST_URL` sets where "Get early access" goes. Unset, it goes to the GitHub
  organisation.
