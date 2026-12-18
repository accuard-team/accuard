/**
 * Dark faceted stone, drawn here and not photographed: each rock is two rings of points round
 * a peak, joined into flat faces and lit from the upper left. The numbers come from a seed, so
 * the server and the browser draw the same stone.
 */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Face = { d: string; fill: string };

function rock(seed: number, cx: number, cy: number, rx: number, ry: number, n = 11): Face[] {
  const r = rng(seed);
  const ring = (k: number, jit: number) =>
    Array.from({ length: n }, (_, i) => {
      const a = ((i + (k < 1 ? 0.5 : 0)) / n) * Math.PI * 2 + (r() - 0.5) * 0.3;
      const m = k * (1 - jit / 2 + r() * jit);
      return [cx + Math.cos(a) * rx * m, cy + Math.sin(a) * ry * m, a] as const;
    });
  const outer = ring(1, 0.34);
  const mid = ring(0.62, 0.3);
  const inner = ring(0.3, 0.4);
  const peak = [cx - rx * 0.08 + r() * rx * 0.1, cy - ry * 0.12] as const;
  const faces: Face[] = [];
  const shade = (a: number, depth: number) => {
    // Light from the upper left; the faces turned away go to black.
    const lit = Math.max(0, Math.cos(a + Math.PI * 0.72));
    const v = Math.round(6 + lit * lit * (26 + depth * 30) + r() * 6);
    return `rgb(${v} ${v} ${v})`;
  };
  const tri = (p: readonly (readonly number[])[], a: number, depth: number) =>
    faces.push({ d: `M${p.map((q) => `${q[0]!.toFixed(1)} ${q[1]!.toFixed(1)}`).join('L')}Z`, fill: shade(a, depth) });
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const [o1, o2, m1, m2, i1, i2] = [outer[i]!, outer[j]!, mid[i]!, mid[j]!, inner[i]!, inner[j]!];
    tri([o1, o2, m1], o1[2], 0);
    tri([m1, o2, m2], o2[2] - 0.2, 0.3);
    tri([m1, m2, i2], m1[2], 0.55);
    tri([m1, i2, i1], m1[2] + 0.25, 0.7);
    tri([i1, i2, peak], i1[2], 1);
  }
  return faces;
}

function Stone({ faces }: { faces: Face[] }) {
  return (
    <>
      {faces.map((f, i) => (
        <path key={i} d={f.d} fill={f.fill} stroke={f.fill} strokeWidth="0.6" />
      ))}
    </>
  );
}

/** One outcrop, for the side of the first screen. `flip` mirrors it for the other side. */
export function Outcrop({ flip, className }: { flip?: boolean; className?: string }) {
  const a = rock(11, 250, 330, 250, 230, 12);
  const b = rock(29, 150, 560, 210, 170, 11);
  const c = rock(53, 420, 610, 190, 150, 10);
  return (
    <svg
      className={className}
      viewBox="0 0 640 780"
      aria-hidden="true"
      style={flip ? { transform: 'scaleX(-1)' } : undefined}
    >
      <g>
        <Stone faces={c} />
        <Stone faces={a} />
        <Stone faces={b} />
      </g>
    </svg>
  );
}

/** A low range of the same stone, for the foot of the page. */
export function Range({ className }: { className?: string }) {
  const spots: [number, number, number, number, number][] = [
    [71, 120, 250, 240, 190],
    [83, 430, 300, 250, 170],
    [97, 760, 270, 270, 200],
    [101, 1090, 300, 250, 180],
    [113, 1400, 250, 260, 200],
    [127, 270, 400, 260, 150],
    [131, 620, 410, 270, 150],
    [149, 950, 420, 280, 150],
    [151, 1270, 410, 270, 150],
  ];
  return (
    <svg className={className} viewBox="0 0 1520 460" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
      <g>
        {spots.map(([s, x, y, rx, ry]) => (
          <Stone key={s} faces={rock(s, x, y, rx, ry, 11)} />
        ))}
      </g>
    </svg>
  );
}
