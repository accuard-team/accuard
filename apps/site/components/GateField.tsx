'use client';

import { useEffect, useId, useRef } from 'react';
import { mountGateField } from '../lib/gate-field.ts';

/**
 * The hero's background: transactions flowing to the gate (../lib/gate-field.ts). Purely
 * decorative, so hidden from assistive technology and never focusable. The picture under the
 * canvas is drawn in SVG; it shows without WebGL, without JavaScript and until the first
 * frame is drawn.
 */
export function GateField({ gate, quiet }: { gate?: string; quiet?: string }) {
  const host = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!host.current || !canvas.current) return;
    return mountGateField(host.current, canvas.current, { gate, quiet });
  }, [gate, quiet]);

  return (
    <div ref={host} className="gf" aria-hidden="true">
      <GateFallback />
      <canvas ref={canvas} className="gf__canvas" />
    </div>
  );
}

/** The same scene, still: streaks on ledger rules, a gate, one hold and one block. */
function GateFallback() {
  const id = useId().replace(/:/g, '');
  const gx = 822;
  let seed = 7;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  const streaks = Array.from({ length: 46 }, () => {
    const y = 28 * (1 + Math.floor(rand() * 31));
    const x = rand() * 1500 - 60;
    const len = 30 + rand() * 70;
    return { y, x, len, o: 0.16 + rand() * 0.24 };
  });
  return (
    <svg
      className="gf__fallback"
      viewBox="0 0 1440 900"
      preserveAspectRatio="xMidYMid slice"
      focusable="false"
    >
      <defs>
        <pattern id={`${id}r`} width="1440" height="28" patternUnits="userSpaceOnUse">
          <path d="M0 27.5H1440" stroke="#16241f" strokeWidth="1" />
        </pattern>
        <radialGradient id={`${id}b`}>
          <stop offset="0" stopColor="#f0584c" stopOpacity="0.85" />
          <stop offset="1" stopColor="#f0584c" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={`${id}h`}>
          <stop offset="0" stopColor="#e8a33a" stopOpacity="0.9" />
          <stop offset="1" stopColor="#e8a33a" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="1440" height="900" fill="#0b1411" />
      <rect width="1440" height="900" fill={`url(#${id}r)`} />
      <path d={`M${gx} 120V780`} stroke="#edf2ee" strokeOpacity="0.16" strokeWidth="1.2" />
      {streaks.map((s, i) => {
        // Gradients on a flat line have no box to fill, so each streak is a dim tail and a head.
        const after = s.x > gx;
        const colour = after ? '#3fbf86' : '#cbdbd3';
        const o = after ? s.o * 1.5 : s.o;
        return (
          <g key={i} stroke={colour} strokeWidth="1.6" strokeLinecap="round">
            <path
              d={`M${s.x.toFixed(1)} ${s.y}h${(s.len * 0.6).toFixed(1)}`}
              strokeOpacity={(o * 0.35).toFixed(2)}
            />
            <path
              d={`M${(s.x + s.len * 0.6).toFixed(1)} ${s.y}h${(s.len * 0.4).toFixed(1)}`}
              strokeOpacity={o.toFixed(2)}
            />
          </g>
        );
      })}
      <circle cx={gx - 16} cy="392" r="10" fill={`url(#${id}h)`} />
      <circle cx={gx - 16} cy="392" r="2" fill="#e8a33a" />
      <circle cx={gx} cy="308" r="26" fill={`url(#${id}b)`} />
      <path
        d={`M${gx - 8} 304l-22 -9M${gx - 8} 311l-26 6M${gx - 6} 300l-12 -18M${gx - 6} 315l-15 17`}
        stroke="#f0584c"
        strokeOpacity="0.55"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
    </svg>
  );
}
