'use client';

import { AnimatePresence, motion, useMotionValue, useReducedMotion, useSpring } from 'motion/react';
import { useEffect, useId, useRef, useState } from 'react';
import { shots } from '@/components/Checks';
import { Logo } from '@/components/Logo';
import { Console, type View } from '@/components/night/Console';
import { docs } from '@/components/night/Nav';
import { Btn, Count, EASE, Pill, Reveal, Words } from '@/components/night/motion';
import { Range } from '@/components/night/Rocks';
import { figures } from '@/components/Proof';
import {
  auditLog,
  brand,
  checkDocs,
  checks,
  decoderCount,
  hero,
  links,
  statement,
  status,
  verdictLabel,
  type Verdict,
} from '@/lib/content';
import { guides } from '@/lib/guides';

const plain = (s: string) => s.replace(/[`*]/g, '');

/* ---------- Where it runs: a slow band of names ---------- */

const names = ['Claude Code', 'Codex', 'Cursor', 'Vercel AI SDK', 'TypeScript', 'Python', 'HTTP API', 'MCP'];

export function Band() {
  return (
    <div className="n-band" aria-label={`Works with ${names.join(', ')}`}>
      <div className="n-band__track" aria-hidden="true">
        {[0, 1].map((k) => (
          <ul key={k}>
            {names.map((n) => (
              <li key={n}>{n}</li>
            ))}
          </ul>
        ))}
      </div>
    </div>
  );
}

/* ---------- The four checks, as cards that stack ---------- */

const head: Record<(typeof checks)[number]['name'], string> = {
  Scanner: `${decoderCount} encodings, unwrapped`,
  Provenance: 'Every address has a source',
  Simulation: 'Run twice on a private fork',
  Policy: 'Denied by default',
};

export function Stack() {
  return (
    <section id="checks" className="n-sec" aria-labelledby="checks-title">
      <div className="n-wrap">
        <header className="n-head">
          <Reveal>
            <Pill>Four checks on every transaction</Pill>
          </Reveal>
          <h2 id="checks-title">
            <Words text={'From request to verdict.\nBefore anything is signed.'} />
          </h2>
          <Reveal delay={0.15}>
            <p className="n-sub">Whatever the agent read, and whatever it says, the calldata decides.</p>
          </Reveal>
        </header>

        <ol className="n-stack">
          {checks.map((c, i) => {
            const cut = c.body.indexOf('. ');
            const first = cut > 0 ? c.body.slice(0, cut + 1) : c.body;
            const rest = cut > 0 ? c.body.slice(cut + 2) : '';
            return (
              <li key={c.name} style={{ top: `calc(var(--n-nav) + 28px + ${i * 18}px)` }}>
                <div className="n-stack__card">
                  <div className="n-stack__say">
                    <p className="n-stack__n">
                      0{i + 1} <span>{c.name}</span>
                    </p>
                    <h3>{head[c.name]}</h3>
                    <p>{first}</p>
                    {rest && (
                      <p className="n-stack__res">
                        <span>In short:</span> {rest}
                      </p>
                    )}
                    <a href={checkDocs[c.name]} className="n-more">
                      Explore {c.name.toLowerCase()}
                      <svg viewBox="0 0 12 12" width="12" height="12" fill="none" aria-hidden="true">
                        <path d="M4.5 3 7.5 6 4.5 9" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                    </a>
                  </div>
                  <div className="n-stack__art" aria-hidden="true">
                    <div className="n-stack__shot" data-ground="night">
                      {shots[c.name]}
                    </div>
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
      </div>
    </section>
  );
}

/* ---------- With and without: two drawings ---------- */

const sources = [
  { x: 96, y: 150, d: 'M5 6h14v9H9l-4 3V6Z' },
  { x: 236, y: 78, d: 'M6 4h9l4 4v12H6V4Zm8 0v5h5' },
  { x: 392, y: 118, d: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Zm-9 9h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18' },
  { x: 60, y: 270, d: 'M4 7h16v11H4V7Zm0 1 8 6 8-6' },
  { x: 430, y: 276, d: 'M8 6 3 12l5 6M16 6l5 6-5 6' },
];
const tangle = [
  'M122 176C210 170 250 250 190 280S150 350 232 392',
  'M262 104C230 170 330 180 300 250S210 300 244 392',
  'M392 144C300 150 240 220 320 262S330 330 258 392',
  'M86 296C150 300 190 250 250 262S330 320 250 392',
  'M430 302C380 300 350 240 290 270S220 350 262 392',
  'M140 190C200 260 330 200 350 290S300 370 268 392',
];

export function Compare() {
  const still = useReducedMotion();
  const draw = (i: number) =>
    still
      ? {}
      : {
          initial: { pathLength: 0, opacity: 0 },
          whileInView: { pathLength: 1, opacity: 1 },
          viewport: { once: true, margin: '0px 0px -20% 0px' },
          transition: { duration: 1.6, delay: 0.15 * i, ease: EASE },
        };
  return (
    <section className="n-sec" aria-labelledby="compare-title">
      <div className="n-wrap">
        <header className="n-head">
          <h2 id="compare-title">
            <Words text={'An agent signs what it reads.\nIt shouldn’t.'} />
          </h2>
          <Reveal delay={0.15}>
            <p className="n-sub">{hero.fact}</p>
          </Reveal>
        </header>

        <Reveal className="n-compare">
          <figure>
            <figcaption>The agent holds the key</figcaption>
            <svg viewBox="0 0 500 460" role="img" aria-label="Tweets, files, web pages, mail and code all reach the wallet, tangled together">
              {tangle.map((d, i) => (
                <motion.path key={d} d={d} fill="none" stroke="#e5e5e5" strokeWidth="1.5" strokeLinecap="round" {...draw(i)} />
              ))}
              {sources.map((s) => (
                <g key={s.d} transform={`translate(${s.x - 26} ${s.y - 26})`}>
                  <rect width="52" height="52" rx="12" fill="#111" stroke="rgb(255 255 255 / 0.16)" />
                  <path d={s.d} transform="translate(14 14)" fill="none" stroke="#e5e5e5" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                </g>
              ))}
              <g transform="translate(205 392)">
                <rect width="90" height="48" rx="12" fill="#111" stroke="rgb(255 255 255 / 0.16)" />
                <text x="45" y="29" textAnchor="middle" fill="#a3a3a3" fontSize="14">
                  Wallet
                </text>
              </g>
            </svg>
          </figure>
          <figure>
            <figcaption>One gate. Every transaction checked</figcaption>
            <div className="n-gate">
              <div className="n-gate__tile">
                <Logo size={92} />
              </div>
              <span className="n-gate__line" />
              <div className="n-gate__to">Wallet</div>
            </div>
          </figure>
        </Reveal>
      </div>
    </section>
  );
}

/* ---------- Every way in ---------- */

const icons: Record<string, string> = {
  how: 'M4 6h16M4 12h10M4 18h16M18 9l3 3-3 3',
  python: 'M5 5h14v14H5V5Zm4 5 3 2-3 2m5 0h3',
  sdk: 'M8 6 3 12l5 6M16 6l5 6-5 6M13.5 5l-3 14',
  mcp: 'M12 3v5m0 8v5M3 12h5m8 0h5M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z',
  api: 'M4 7h16v4H4V7Zm0 6h16v4H4v-4Zm3-4h.01M7 15h.01',
  diel: 'M7 18a4.5 4.5 0 0 1-.6-8.96A6 6 0 0 1 18 10.5a3.75 3.75 0 0 1-.5 7.5H7Z',
};
const where: Record<string, string> = {
  how: '#how',
  python: '/python',
  sdk: '/docs/sdk',
  mcp: '/docs/mcp',
  api: '/docs/http-api',
  diel: '/docs/quickstart',
};

export function Ways() {
  return (
    <section className="n-sec" aria-labelledby="ways-title">
      <div className="n-wrap">
        <header className="n-head n-head--left">
          <h2 id="ways-title">
            <Words text={'Every way in.\nAlready built.'} />
          </h2>
          <Reveal delay={0.15}>
            <p className="n-sub">The same firewall, from wherever your agent runs.</p>
          </Reveal>
        </header>
        <ul className="n-ways">
          {guides.map((g, i) => (
            <Reveal as="li" key={g.id} delay={0.06 * (i % 3)}>
              <a href={where[g.id] ?? '/docs'} className="n-way">
                <span className="n-beam" aria-hidden="true" />
                <svg viewBox="0 0 24 24" width="30" height="30" fill="none" aria-hidden="true">
                  <path d={icons[g.id] ?? icons.how} stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                <h3>{g.tab}</h3>
                <p>{plain(g.lead)}</p>
                <code>{g.hint}</code>
              </a>
            </Reveal>
          ))}
        </ul>
      </div>
    </section>
  );
}

/* ---------- The console, three ways ---------- */

const views: { id: View; label: string; d: string }[] = [
  { id: 'overview', label: 'System overview', d: 'M4 11 12 4l8 7v9h-5v-6H9v6H4v-9Z' },
  { id: 'log', label: 'Decision log', d: 'M4 6h16v12H4V6Zm3 4h10M7 14h6' },
  { id: 'approval', label: 'Approvals', d: 'M7 11V8a5 5 0 0 1 10 0v3m-11 0h12v9H6v-9Zm6 3v3' },
];

export function Board() {
  const [view, setView] = useState<View>('overview');
  const id = useId();
  return (
    <section className="n-sec" aria-labelledby="board-title">
      <div className="n-wrap">
        <header className="n-head">
          <h2 id="board-title">
            <Words text="Every decision, in one place" />
          </h2>
          <Reveal delay={0.15}>
            <p className="n-sub">What was asked, which rule answered, and what happened next.</p>
          </Reveal>
        </header>

        <Reveal>
          <div className="n-tabs" role="tablist" aria-label="Console views">
            {views.map((v) => (
              <motion.button
                key={v.id}
                type="button"
                role="tab"
                id={`${id}-${v.id}`}
                aria-selected={view === v.id}
                aria-controls={`${id}-panel`}
                className="n-tab"
                onClick={() => setView(v.id)}
                whileTap={{ scale: 0.975 }}
                transition={{ type: 'spring', stiffness: 520, damping: 28 }}
              >
                {view === v.id && (
                  <motion.span
                    layoutId={`${id}-on`}
                    className="n-tab__on"
                    transition={{ type: 'spring', stiffness: 320, damping: 32 }}
                  />
                )}
                <span className="n-tab__ico">
                  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" aria-hidden="true">
                    <path d={v.d} stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </span>
                <span>{v.label}</span>
              </motion.button>
            ))}
          </div>

          <div className="n-board" role="tabpanel" id={`${id}-panel`} aria-labelledby={`${id}-${view}`}>
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={view}
                initial={{ opacity: 0, y: 14, filter: 'blur(8px)' }}
                animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
                exit={{ opacity: 0, y: -10, filter: 'blur(8px)' }}
                transition={{ duration: 0.45, ease: EASE }}
              >
                <Console view={view} />
              </motion.div>
            </AnimatePresence>
          </div>
        </Reveal>
      </div>
    </section>
  );
}

/* ---------- Why it exists, and the demo's decisions passing by ---------- */

const tone: Record<Verdict, string> = { allow: 'ok', needs_approval: 'hold', block: 'no' };

export function Voice() {
  return (
    <section className="n-sec n-sec--wide" aria-labelledby="voice-title">
      <div className="n-wrap">
        <header className="n-head">
          <Reveal>
            <Pill>Why it exists</Pill>
          </Reveal>
          <p id="voice-title" className="n-voice">
            <Words text={plain(statement)} />
          </p>
        </header>
      </div>
      <div className="n-pass" aria-label="Decisions from the policy demo">
        <div className="n-pass__track">
          {[0, 1].map((k) => (
            <ul key={k} aria-hidden={k === 1 || undefined}>
              {auditLog.map((e) => (
                <li key={e.id}>
                  <p>{e.reasons[0]!.message}</p>
                  <div>
                    <span className="n-chip" data-tone={tone[e.verdict]}>
                      {verdictLabel[e.verdict]}
                    </span>
                    <span>
                      <b>{e.title}</b>
                      <code>{e.reasons[0]!.rule}</code>
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ---------- By the numbers ---------- */

const marks = [
  'M5 12.5 10 17 19 7',
  'M5 20V11m7 9V5m7 15v-6',
  'M13 3 5 13h6l-1 8 8-10h-6l1-8Z',
  'M8 6 3 12l5 6M16 6l5 6-5 6',
];

export function Numbers() {
  return (
    <section className="n-sec" aria-labelledby="numbers-title">
      <div className="n-wrap">
        <header className="n-head">
          <Reveal>
            <Pill>By the numbers</Pill>
          </Reveal>
          <h2 id="numbers-title">
            <Words text={'Measured from outside,\non the live app.'} />
          </h2>
        </header>
        <ul className="n-nums" data-n={figures.length}>
          {figures.map((f, i) => (
            <Reveal as="li" key={f.label} delay={0.07 * i}>
              <svg viewBox="0 0 24 24" width="40" height="40" fill="none" aria-hidden="true">
                <path d={marks[i % marks.length]} stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              <p className="n-nums__v">
                <Count to={f.value} />
                {f.unit}
              </p>
              <p className="n-nums__l">{f.label}</p>
            </Reveal>
          ))}
        </ul>
      </div>
    </section>
  );
}

/* ---------- The last word, and the footer ---------- */

/**
 * The name, set as wide as the page, in glass. Three copies sit on top of each other: the
 * glass itself, which a filter lights once and which then never repaints; a green light
 * seen through it; and a white glint on its face. Only the last two follow the pointer, so
 * moving over the word costs almost nothing.
 */
function FootWord() {
  const still = useReducedMotion();
  const box = useRef<HTMLParagraphElement>(null);
  const lamp = useRef<SVGFEPointLightElement>(null);
  const rect = useRef<DOMRect | null>(null);
  const x = useMotionValue(50);
  const y = useMotionValue(50);
  const on = useMotionValue(0);
  // Slower than the hand and with no overshoot: the light glides after the pointer.
  const glide = { stiffness: 46, damping: 22, mass: 1 };
  const sx = useSpring(x, glide);
  const sy = useSpring(y, glide);
  const son = useSpring(on, { stiffness: 30, damping: 20, mass: 1 });

  useEffect(() => {
    const place = () => {
      const el = box.current?.firstElementChild as HTMLElement | null;
      if (!el || !lamp.current) return;
      lamp.current.setAttribute('x', String(el.offsetWidth * 0.22));
      lamp.current.setAttribute('y', String(-el.offsetHeight * 0.3));
      rect.current = null;
    };
    place();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, []);

  return (
    <motion.p
      ref={box}
      className="n-foot__word"
      aria-hidden="true"
      style={{ '--mx': sx, '--my': sy, '--on': son } as never}
      onPointerEnter={(e) => {
        rect.current = (e.currentTarget.firstElementChild as HTMLElement).getBoundingClientRect();
      }}
      onPointerMove={(e) => {
        if (still) return;
        const r =
          rect.current ??
          (rect.current = (e.currentTarget.firstElementChild as HTMLElement).getBoundingClientRect());
        x.set(((e.clientX - r.left) / r.width) * 100);
        y.set(((e.clientY - r.top) / r.height) * 100);
        on.set(1);
      }}
      onPointerLeave={() => {
        rect.current = null;
        on.set(0);
      }}
    >
      <span className="n-glass">{brand.name}</span>
      <span className="n-glass__tint">{brand.name}</span>
      <span className="n-glass__glint">{brand.name}</span>
      <svg width="0" height="0" focusable="false">
        <filter id="n-glass" x="-5%" y="-25%" width="110%" height="150%" colorInterpolationFilters="sRGB">
          {/* The fill is nearly clear, so first make a solid copy of the letters to light. */}
          <feColorMatrix in="SourceAlpha" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 60 0" result="solid" />
          <feGaussianBlur in="solid" stdDeviation="5" result="bump" />
          <feSpecularLighting in="bump" surfaceScale="7" specularConstant="1.25" specularExponent="30" lightingColor="#ffffff" result="s1">
            <fePointLight ref={lamp} x="280" y="-70" z="150" />
          </feSpecularLighting>
          <feComposite in="s1" in2="solid" operator="in" result="shine" />
          <feSpecularLighting in="bump" surfaceScale="6" specularConstant="0.7" specularExponent="18" lightingColor="#8dffe0" result="s2">
            <feDistantLight azimuth="62" elevation="26" />
          </feSpecularLighting>
          <feComposite in="s2" in2="solid" operator="in" result="under-light" />
          <feMorphology in="solid" operator="erode" radius="1.2" result="core" />
          <feComposite in="solid" in2="core" operator="out" result="edge" />
          <feColorMatrix in="edge" type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 0.42 0" result="rim" />
          <feGaussianBlur in="solid" stdDeviation="12" result="soft" />
          <feOffset in="soft" dy="14" result="drop" />
          <feComposite in="drop" in2="solid" operator="out" result="cast" />
          <feColorMatrix in="cast" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 0.6 0" result="shadow" />
          <feMerge>
            <feMergeNode in="shadow" />
            <feMergeNode in="SourceGraphic" />
            <feMergeNode in="under-light" />
            <feMergeNode in="shine" />
            <feMergeNode in="rim" />
          </feMerge>
        </filter>
      </svg>
    </motion.p>
  );
}

export function End() {
  const cols = [
    {
      title: 'Product',
      items: [
        ['How it works', '#how'],
        ['Attack lab', '#lab'],
        ['Playground', '#playground'],
        ...(links.app ? [['Open the app', links.app]] : []),
      ],
    },
    ...docs.slice(0, 3).map((c) => ({ title: c.title, items: c.items.map((x) => [...x]) })),
  ];
  return (
    <footer className="n-end">
      <section className="n-cta" aria-labelledby="cta-title">
        <div className="n-wrap">
          <h2 id="cta-title">
            <Words text={'Test it on\nyour agent.'} />
          </h2>
          <Reveal delay={0.1}>
            <p className="n-sub">
              Building an agent that holds a wallet on Robinhood Chain? Try {brand.name} against it
              before launch: the app is open, and the SDK is on npm.
            </p>
          </Reveal>
          <Reveal delay={0.2} className="n-cta__actions">
            {links.app && (
              <Btn href={links.app} size="lg">
                Open the app
              </Btn>
            )}
            <Btn href="/docs/quickstart" kind="ghost" size="lg">
              Read the quickstart
            </Btn>
          </Reveal>
        </div>
        <Range className="n-cta__range" />
      </section>

      <div className="n-foot">
        <div className="n-wrap n-foot__in">
          <div className="n-foot__about">
            <Logo size={36} />
            <p>
              A firewall between an AI agent
              <br />
              and its wallet.
            </p>
            <Pill>Pre-release</Pill>
            <div className="n-foot__social">
              <a href={links.org} rel="noopener" className="n-foot__gh" aria-label={`${brand.name} on GitHub`}>
                <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden="true">
                  <path d="M12 2a10 10 0 0 0-3.16 19.49c.5.09.68-.22.68-.48v-1.7c-2.78.6-3.37-1.34-3.37-1.34-.46-1.16-1.11-1.47-1.11-1.47-.9-.62.07-.6.07-.6 1 .07 1.53 1.03 1.53 1.03.9 1.52 2.34 1.08 2.91.83.09-.65.35-1.09.63-1.34-2.22-.25-4.56-1.11-4.56-4.94 0-1.09.39-1.98 1.03-2.68-.1-.25-.45-1.27.1-2.64 0 0 .84-.27 2.75 1.02a9.6 9.6 0 0 1 5 0c1.91-1.29 2.75-1.02 2.75-1.02.55 1.37.2 2.39.1 2.64.64.7 1.03 1.59 1.03 2.68 0 3.84-2.34 4.68-4.57 4.93.36.31.68.92.68 1.85v2.75c0 .27.18.58.69.48A10 10 0 0 0 12 2Z" />
                </svg>
              </a>
              <a href={links.x} rel="noopener" className="n-foot__gh" aria-label={`${brand.name} on X`}>
                <svg viewBox="0 0 24 24" width="19" height="19" fill="currentColor" aria-hidden="true">
                  <path d="M17.75 3h3.07l-6.7 7.66L22 21h-6.17l-4.83-6.32L5.47 21H2.4l7.17-8.2L2 3h6.33l4.37 5.78L17.75 3Zm-1.08 16.17h1.7L7.4 4.74H5.58l11.09 14.43Z" />
                </svg>
              </a>
            </div>
            <small>{status.text}</small>
          </div>
          {cols.map((c) => (
            <div key={c.title} className="n-foot__col">
              <p>{c.title}</p>
              <ul>
                {c.items.map(([label, href]) => (
                  <li key={href}>
                    <a href={href}>{label}</a>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <FootWord />
      </div>
    </footer>
  );
}
