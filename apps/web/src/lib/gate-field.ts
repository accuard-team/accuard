/**
 * The gate field: a moving picture of what the product does, drawn with raw WebGL.
 *
 * Transactions run left to right along the rules of a ledger towards a gate (the firewall).
 * Most pass and turn allow-green; some slow down and wait in amber for a human, who mostly lets
 * them through; attacks hit the gate, flash block-red and scatter. The ground is a faint
 * engraving of ledger rules and banknote lines.
 *
 * Every particle's path is a closed-form function of time, worked out in the vertex shader, so
 * the CPU only sets a few uniforms a frame: one instanced draw for the particles and one
 * full-screen quad for the ground. WebGL2 when there is one, WebGL1 with instancing when not.
 * Nothing is fetched and nothing is written into a style attribute, so it runs under a strict
 * nonce-based Content-Security-Policy.
 *
 * The marketing site and the web app use the same file; keep the two copies identical.
 */

export type GateFieldOptions = {
  /** Selector, inside the host's section, of the element the gate stands just before. */
  gate?: string;
  /** Selector of the text the field dims itself behind, so the copy keeps its contrast. */
  quiet?: string;
};

// ---------------------------------------------------------------- shaders (GLSL ES 1.00)

const PARTICLE_VS = `
precision highp float;
attribute vec2 a_corner;
attribute vec4 a_seed;   // lane, speed, phase, depth
attribute vec4 a_meta;   // fate (0 allow, 1 hold, 2 block), piece (0 main, 1+ debris), r1, r2
uniform vec2 u_res;
uniform float u_time;
uniform float u_gate;
uniform float u_row;
uniform vec3 u_pointer;  // x, y, strength
uniform vec4 u_quiet[8];
uniform float u_quietN;
varying vec3 v_col;
varying vec3 v_seg;      // along (px), across (px), length (px)
varying vec2 v_shape;    // radius (px), glow (0 streak, 1 soft disc)

const float X0 = -60.0;
const float D1 = 70.0;
const float D2 = 46.0;
const float QUIET = 0.2;
const vec3 NEUTRAL = vec3(0.80, 0.86, 0.83);
const vec3 ALLOW = vec3(0.247, 0.749, 0.525);
const vec3 HOLD = vec3(0.910, 0.639, 0.227);
const vec3 BLOCK = vec3(0.941, 0.345, 0.298);

float S; float GS; float TA; float TH; float TD; float H; float fate; float rejected;

// Where the particle is along its row at time t.
float xAt(float t) {
  if (fate < 0.5) return X0 + S * t;
  if (fate < 1.5) {
    if (t < TA) return X0 + S * t;
    float u = t - TA;
    if (u < TH) return GS - D1 + S * u - S * S * u * u / (4.0 * D1);
    u -= TH;
    if (u < H || rejected > 0.5) return GS;
    u -= H;
    if (u < TD) return GS + S * S * u * u / (4.0 * D2);
    return GS + D2 + S * (u - TD);
  }
  return min(X0 + S * t, u_gate - 1.5);
}

void main() {
  float depth = a_seed.w;
  fate = a_meta.x;
  float piece = a_meta.y;
  float r1 = a_meta.z;
  float r2 = a_meta.w;
  rejected = (fate > 0.5 && fate < 1.5 && r2 > 0.72) ? 1.0 : 0.0;

  float scale = clamp(u_res.x / 1440.0, 0.55, 1.0);
  S = mix(64.0, 160.0, a_seed.y) * (0.55 + 0.45 * depth) * scale;
  GS = u_gate - 9.0 - 14.0 * r1;
  TA = (GS - D1 - X0) / S;
  TH = 2.0 * D1 / S;
  TD = 2.0 * D2 / S;
  H = 1.1 + 1.9 * fract(r1 * 7.13);
  float TG = (u_gate - 1.5 - X0) / S;
  float X1 = u_res.x + 60.0;
  float T;
  if (fate < 0.5) T = (X1 - X0) / S;
  else if (fate < 1.5) T = TA + TH + H + (rejected > 0.5 ? 1.6 : TD + (X1 - GS - D2) / S);
  else T = TG + 1.9;
  float t = fract(u_time / T + a_seed.z) * T;

  // Main particles ride the ledger rules; the dust drifts between them.
  float rows = max(1.0, floor(u_res.y / u_row) - 1.0);
  float y = depth > 0.6 ? (floor(a_seed.x * rows) + 1.0) * u_row : a_seed.x * u_res.y;
  float trail = 0.10 + 0.22 * depth;
  vec2 head = vec2(xAt(t), y);
  vec2 tail = vec2(xAt(t - trail), y);

  vec3 col = NEUTRAL;
  float a = mix(0.11, 0.26, depth);
  float r = mix(0.55, 1.0, depth);
  float glow = 0.0;
  float past = smoothstep(u_gate - 4.0, u_gate + 36.0, head.x);
  float cross = exp(-pow((head.x - u_gate) / 16.0, 2.0));

  if (fate < 0.5) {
    // Allowed: through the gate, a brief light as it crosses, green from then on.
    col = mix(NEUTRAL, ALLOW, past);
    a = mix(a, a * 1.8 + 0.06, past) + 0.55 * cross * step(0.6, depth);
  } else if (fate < 1.5) {
    // Held: slows, waits amber for a human, then goes on in green or is turned away.
    float u = t - TA;
    float slow = clamp(u / TH, 0.0, 1.0);
    float w = u - TH;
    col = mix(NEUTRAL, HOLD, slow);
    a = mix(a, 0.85, slow);
    if (w > 0.0 && w < H) {
      a *= 0.78 + 0.22 * sin(w * 5.0);
      r += 0.7;
      tail = head;
    } else if (w >= H) {
      float v = w - H;
      if (rejected > 0.5) {
        col = mix(HOLD, BLOCK, clamp(v * 2.0, 0.0, 1.0));
        a = 0.85 * exp(-2.6 * v);
        r += 0.7;
        head.y += 10.0 * v;
        tail = head;
      } else {
        float k = clamp(v / TD, 0.0, 1.0);
        col = mix(HOLD, ALLOW, k);
        a = mix(0.85, 0.6, k) + 0.5 * cross;
      }
    }
  } else {
    // Blocked: it reddens on approach, the gate flashes, the pieces scatter and fade.
    float u = t - TG;
    if (piece < 0.5) {
      if (u > 0.0) {
        col = BLOCK;
        glow = 1.0;
        r = 4.0 + 24.0 * (1.0 - exp(-7.0 * u));
        a = 0.95 * exp(-4.5 * u);
        head = vec2(u_gate, y);
        tail = head;
      } else {
        float k = smoothstep(-0.7, 0.0, u);
        col = mix(NEUTRAL, BLOCK, k);
        a = mix(a, 0.8, k);
      }
    } else if (u <= 0.0) {
      a = 0.0;
    } else {
      float ang = 3.14159 + (r1 - 0.5) * 2.2 + (piece - 3.0) * 0.34;
      vec2 dir = vec2(cos(ang), sin(ang));
      float vd = 70.0 + 150.0 * fract(r2 * 3.7 + piece * 0.31);
      float u0 = max(u - 0.05, 0.0);
      vec2 o = vec2(u_gate, y);
      head = o + dir * vd * (1.0 - exp(-2.8 * u)) / 2.8 + vec2(0.0, 14.0 * u * u);
      tail = o + dir * vd * (1.0 - exp(-2.8 * u0)) / 2.8 + vec2(0.0, 14.0 * u0 * u0);
      col = BLOCK;
      a = 0.9 * exp(-2.2 * u);
      r = 0.75;
    }
  }

  // The pointer: a little parallax between layers, and rows bend towards it before the gate.
  vec2 toP = u_pointer.xy - head;
  float pull = u_pointer.z * exp(-dot(toP, toP) / 28800.0) * step(head.x, u_gate - 20.0);
  float dy = toP.y * 0.1 * pull + (u_pointer.y / u_res.y - 0.5) * (depth - 0.6) * 14.0 * u_pointer.z;
  head.y += dy;
  tail.y += dy;

  a *= smoothstep(X0, X0 + 120.0, head.x) * (1.0 - smoothstep(u_res.x - 100.0, u_res.x + 40.0, head.x));

  // Behind text the field steps back, so the copy keeps its contrast.
  float q = 1.0;
  for (int i = 0; i < 8; i++) {
    if (float(i) >= u_quietN) break;
    vec4 b = u_quiet[i];
    float fx = smoothstep(b.x - 14.0, b.x + 6.0, head.x) * (1.0 - smoothstep(b.z - 6.0, b.z + 14.0, head.x));
    float fy = smoothstep(b.y - 14.0, b.y + 6.0, head.y) * (1.0 - smoothstep(b.w - 6.0, b.w + 14.0, head.y));
    q = min(q, 1.0 - fx * fy * (1.0 - QUIET));
  }
  a *= q;

  vec2 d = head - tail;
  float len = length(d);
  vec2 dn = len > 0.001 ? d / len : vec2(1.0, 0.0);
  vec2 nn = vec2(-dn.y, dn.x);
  float R = r + 1.0;
  float along = a_corner.x * 0.5 + 0.5;
  vec2 p = mix(tail, head, along) + dn * R * a_corner.x + nn * R * a_corner.y;
  v_seg = vec3(along * len + a_corner.x * R, a_corner.y * R, len);
  v_shape = vec2(r, glow);
  v_col = col * a;
  if (a < 0.004) p = vec2(-10000.0);
  gl_Position = vec4(p.x / u_res.x * 2.0 - 1.0, 1.0 - p.y / u_res.y * 2.0, 0.0, 1.0);
}
`;

const PARTICLE_FS = `
precision mediump float;
varying vec3 v_col;
varying vec3 v_seg;
varying vec2 v_shape;
void main() {
  float s = v_seg.x;
  float len = v_seg.z;
  float r = v_shape.x;
  float d = length(vec2(max(0.0, max(-s, s - len)), v_seg.y));
  float streak = 1.0 - smoothstep(r - 0.7, r + 0.7, d);
  float g = len > 0.5 ? clamp(s / len, 0.0, 1.0) : 1.0;
  streak *= 0.1 + 0.9 * g * g;
  float disc = exp(-3.2 * d * d / (r * r));
  gl_FragColor = vec4(v_col * mix(streak, disc, v_shape.y), 0.0);
}
`;

const GROUND_VS = `
attribute vec2 a_corner;
void main() { gl_Position = vec4(a_corner, 0.0, 1.0); }
`;

const GROUND_FS = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
uniform vec2 u_res;
uniform float u_dpr;
uniform float u_time;
uniform float u_gate;
uniform float u_row;
uniform vec4 u_quiet[8];
uniform float u_quietN;
void main() {
  vec2 p = vec2(gl_FragCoord.x, u_res.y * u_dpr - gl_FragCoord.y) / u_dpr;
  vec3 col = vec3(0.043, 0.078, 0.067);

  // Ledger rules.
  float ry = abs(fract(p.y / u_row + 0.5) - 0.5) * u_row;
  float rule = 1.0 - smoothstep(0.0, 0.9, ry);

  // Engraving: banknote lines, in slow-moving patches.
  float w = p.y / 7.0 + 3.2 * sin(p.x * 0.0061 + p.y * 0.0019) + 2.1 * sin(p.x * 0.0023 - p.y * 0.0041 + u_time * 0.04);
  float eng = 1.0 - smoothstep(0.15, 0.45, abs(fract(w) - 0.5));
  float patch = smoothstep(0.15, 0.85, 0.5 + 0.5 * sin(p.x * 0.0021 + 1.3) * sin(p.y * 0.0034 + 0.4 + u_time * 0.01));
  col += vec3(0.018, 0.032, 0.027) * rule + vec3(0.010, 0.021, 0.017) * eng * patch;

  // The gate: a hairline with a tick at every rule, and a faint glow.
  float gx = abs(p.x - u_gate);
  float core = 1.0 - smoothstep(0.4, 1.3, gx);
  float tick = (1.0 - smoothstep(0.3, 1.0, ry)) * (1.0 - smoothstep(5.0, 6.0, gx));
  float glow = exp(-gx * gx / 1352.0);
  float fy = p.y / u_res.y;
  float vfade = smoothstep(0.0, 0.16, fy) * (1.0 - smoothstep(0.86, 1.0, fy));
  // Where the gate runs behind text (stacked layouts), it fades back.
  for (int i = 0; i < 8; i++) {
    if (float(i) >= u_quietN) break;
    vec4 b = u_quiet[i];
    vec2 lo = smoothstep(b.xy - 10.0, b.xy + 4.0, p);
    vec2 hi = 1.0 - smoothstep(b.zw - 4.0, b.zw + 10.0, p);
    vfade *= 1.0 - 0.8 * lo.x * lo.y * hi.x * hi.y;
  }
  col += (vec3(0.93, 0.95, 0.93) * (0.15 * core + 0.09 * tick) + vec3(0.25, 0.75, 0.52) * 0.03 * glow) * vfade;

  // A soft vignette keeps the edges quiet.
  vec2 c = p / u_res - 0.5;
  col *= 1.0 - 0.35 * dot(c, c);
  gl_FragColor = vec4(col, 1.0);
}
`;

// ---------------------------------------------------------------- setup

type GL = WebGLRenderingContext | WebGL2RenderingContext;

type Instancing = {
  divisor: (loc: number, d: number) => void;
  draw: (mode: number, first: number, count: number, instances: number) => void;
};

type Resources = {
  ground: WebGLProgram;
  dots: WebGLProgram;
  quad: WebGLBuffer;
  inst: WebGLBuffer;
  total: number;
  instancing: Instancing;
  u: Record<string, WebGLUniformLocation | null>;
};

/** Seeded, so every visitor sees the same field. */
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Eight floats a particle. A blocked transaction brings five pieces of debris with it. */
function particles(count: number): { data: Float32Array; length: number } {
  const rand = mulberry32(0x0d1a7);
  const out: number[] = [];
  for (let i = 0; i < count; i++) {
    const f = rand();
    const fate = f < 0.76 ? 0 : f < 0.88 ? 1 : 2;
    const dust = fate === 0 && rand() < 0.3;
    const depth = dust ? 0.3 + rand() * 0.28 : 0.66 + rand() * 0.34;
    const lane = rand();
    const speed = rand();
    const phase = rand();
    const r1 = rand();
    const r2 = rand();
    const pieces = fate === 2 ? 6 : 1;
    for (let k = 0; k < pieces; k++) out.push(lane, speed, phase, depth, fate, k, r1, r2);
  }
  return { data: new Float32Array(out), length: out.length / 8 };
}

function compile(gl: GL, vs: string, fs: string, attribs: string[]): WebGLProgram | null {
  const prog = gl.createProgram();
  const shaders: WebGLShader[] = [];
  const stages: [number, string][] = [
    [gl.VERTEX_SHADER, vs],
    [gl.FRAGMENT_SHADER, fs],
  ];
  for (const [type, src] of stages) {
    const sh = gl.createShader(type);
    if (!sh) return null;
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      if (!gl.isContextLost()) console.warn('gate field:', gl.getShaderInfoLog(sh));
      gl.deleteShader(sh);
      return null;
    }
    gl.attachShader(prog, sh);
    shaders.push(sh);
  }
  attribs.forEach((name, i) => gl.bindAttribLocation(prog, i, name));
  gl.linkProgram(prog);
  shaders.forEach((sh) => gl.deleteShader(sh));
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    gl.deleteProgram(prog);
    return null;
  }
  return prog;
}

/** Quality steps, taken one at a time while frames run slow: fewer particles, fewer pixels. */
const LEVELS = [
  { count: 1, scale: 1 },
  { count: 0.7, scale: 0.85 },
  { count: 0.5, scale: 0.7 },
  { count: 0.35, scale: 0.55 },
] as const;

/** The moment shown, still, to people who asked for reduced motion. */
const STILL_AT = 8.4;

/**
 * Draws the field into `canvas` and keeps it running while it is on screen. `host` gets
 * data-gl="on" once a frame is drawn, and "off" when there is no WebGL (show the fallback).
 * Returns the function that stops everything and gives the GPU memory back.
 */
export function mountGateField(
  host: HTMLElement,
  canvas: HTMLCanvasElement,
  opts: GateFieldOptions = {},
): () => void {
  const attrs: WebGLContextAttributes = {
    alpha: false,
    antialias: false,
    depth: false,
    stencil: false,
    premultipliedAlpha: true,
    preserveDrawingBuffer: false,
    powerPreference: 'default',
  };
  let found: GL | null = null;
  try {
    found =
      (canvas.getContext('webgl2', attrs) as WebGL2RenderingContext | null) ??
      (canvas.getContext('webgl', attrs) as WebGLRenderingContext | null);
  } catch {
    found = null;
  }
  if (!found) {
    host.setAttribute('data-gl', 'off');
    return () => host.removeAttribute('data-gl');
  }
  const gl: GL = found;
  const isGL2 =
    typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext;
  const loseExt = gl.getExtension('WEBGL_lose_context');

  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const small = matchMedia('(max-width: 700px), (pointer: coarse)');
  const section = host.closest('section') ?? host.parentElement ?? host;

  // Everything that lives on the GPU; rebuilt after a lost context comes back.
  let res: Resources | null = null;

  function build(): boolean {
    let instancing: Instancing;
    if (isGL2) {
      const g2 = gl as WebGL2RenderingContext;
      instancing = {
        divisor: (l, d) => g2.vertexAttribDivisor(l, d),
        draw: (m, f, c, n) => g2.drawArraysInstanced(m, f, c, n),
      };
    } else {
      const ext = gl.getExtension('ANGLE_instanced_arrays');
      if (!ext) return false;
      instancing = {
        divisor: (l, d) => ext.vertexAttribDivisorANGLE(l, d),
        draw: (m, f, c, n) => ext.drawArraysInstancedANGLE(m, f, c, n),
      };
    }
    const ground = compile(gl, GROUND_VS, GROUND_FS, ['a_corner']);
    const dots = compile(gl, PARTICLE_VS, PARTICLE_FS, ['a_corner', 'a_seed', 'a_meta']);
    const quad = gl.createBuffer();
    const inst = gl.createBuffer();
    if (!ground || !dots) return false;

    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const { data, length } = particles(small.matches ? 420 : 950);
    gl.bindBuffer(gl.ARRAY_BUFFER, inst);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);

    const u: Record<string, WebGLUniformLocation | null> = {};
    for (const n of ['u_res', 'u_dpr', 'u_time', 'u_gate', 'u_row', 'u_quiet', 'u_quietN'])
      u[`g.${n}`] = gl.getUniformLocation(ground, n);
    for (const n of ['u_res', 'u_time', 'u_gate', 'u_row', 'u_pointer', 'u_quiet', 'u_quietN'])
      u[`d.${n}`] = gl.getUniformLocation(dots, n);
    res = { ground, dots, quad, inst, total: length, instancing, u };
    return true;
  }

  function free() {
    if (res && !gl.isContextLost()) {
      gl.deleteProgram(res.ground);
      gl.deleteProgram(res.dots);
      gl.deleteBuffer(res.quad);
      gl.deleteBuffer(res.inst);
    }
    res = null;
  }

  // ---- layout: size, gate position, quiet rectangles (CSS pixels, relative to the canvas)
  let W = 1;
  let H = 1;
  let gate = 0;
  let row = 28;
  let level = 0;
  const quiet = new Float32Array(32);
  let quietN = 0;

  function layout() {
    const box = canvas.getBoundingClientRect();
    W = Math.max(1, box.width);
    H = Math.max(1, box.height);
    const cap = small.matches ? 1.5 : 2;
    const dpr = Math.min(window.devicePixelRatio || 1, cap) * LEVELS[level]!.scale;
    const cw = Math.max(1, Math.round(W * dpr));
    const ch = Math.max(1, Math.round(H * dpr));
    if (canvas.width !== cw) canvas.width = cw;
    if (canvas.height !== ch) canvas.height = ch;
    row = W < 700 ? 24 : 28;

    gate = W * 0.84;
    const g = opts.gate ? section.querySelector<HTMLElement>(opts.gate) : null;
    if (g) {
      const gb = g.getBoundingClientRect();
      const gap = parseFloat(getComputedStyle(g.parentElement ?? g).columnGap) || 0;
      const x = gb.left - box.left - gap / 2;
      if (x > W * 0.35 && x < W * 0.95) gate = x;
    }

    quietN = 0;
    if (opts.quiet) {
      for (const el of Array.from(section.querySelectorAll<HTMLElement>(opts.quiet))) {
        if (quietN >= 8) break;
        const b = el.getBoundingClientRect();
        if (b.width === 0 || b.height === 0) continue;
        quiet.set(
          [
            b.left - box.left - 8,
            b.top - box.top - 6,
            b.right - box.left + 8,
            b.bottom - box.top + 6,
          ],
          quietN * 4,
        );
        quietN++;
      }
    }
  }

  // ---- pointer: eased; mouse and pen only, so touch never moves anything
  const ptr = { x: 0, y: 0, s: 0, tx: 0, ty: 0, ts: 0 };
  function onPointer(e: PointerEvent) {
    if (e.pointerType === 'touch') return;
    const b = canvas.getBoundingClientRect();
    ptr.tx = e.clientX - b.left;
    ptr.ty = e.clientY - b.top;
    ptr.ts = ptr.ty > -40 && ptr.ty < b.height + 40 ? 1 : 0;
  }
  function onLeave() {
    ptr.ts = 0;
  }

  // ---- drawing
  let time = 0;
  function draw() {
    if (!res || gl.isContextLost()) return;
    const { ground, dots, quad, inst, total, instancing, u } = res;
    gl.viewport(0, 0, canvas.width, canvas.height);

    gl.disable(gl.BLEND);
    gl.useProgram(ground);
    gl.bindBuffer(gl.ARRAY_BUFFER, quad);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.uniform2f(u['g.u_res']!, W, H);
    gl.uniform1f(u['g.u_dpr']!, canvas.width / W);
    gl.uniform1f(u['g.u_time']!, time);
    gl.uniform1f(u['g.u_gate']!, gate);
    gl.uniform1f(u['g.u_row']!, row);
    gl.uniform4fv(u['g.u_quiet']!, quiet);
    gl.uniform1f(u['g.u_quietN']!, quietN);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.useProgram(dots);
    gl.uniform2f(u['d.u_res']!, W, H);
    gl.uniform1f(u['d.u_time']!, time);
    gl.uniform1f(u['d.u_gate']!, gate);
    gl.uniform1f(u['d.u_row']!, row);
    gl.uniform3f(u['d.u_pointer']!, ptr.x, ptr.y, ptr.s);
    gl.uniform4fv(u['d.u_quiet']!, quiet);
    gl.uniform1f(u['d.u_quietN']!, quietN);
    gl.bindBuffer(gl.ARRAY_BUFFER, inst);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 32, 0);
    instancing.divisor(1, 1);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 32, 16);
    instancing.divisor(2, 1);
    instancing.draw(gl.TRIANGLE_STRIP, 0, 4, Math.floor(total * LEVELS[level]!.count));
    instancing.divisor(1, 0);
    instancing.divisor(2, 0);
    gl.disableVertexAttribArray(1);
    gl.disableVertexAttribArray(2);
  }

  // ---- the loop: runs only while on screen, the tab is visible and motion is welcome
  let raf = 0;
  let last = 0;
  let onScreen = true;
  let lost = false;
  let released = false;
  let releaseTimer = 0;
  // Frame intervals of the current window; the first window after a start is a warm-up
  // (page load, hydration and fonts make a few long frames that say nothing about the GPU).
  const intervals: number[] = [];
  let warm = 0;

  const live = () => onScreen && !document.hidden && !reduced.matches && !lost && !!res;

  function frame(now: number) {
    raf = 0;
    if (!live()) return;
    if (last) {
      const ms = now - last;
      time += Math.min(ms / 1000, 0.05);
      // Adaptive quality: if the typical frame keeps taking longer than 20 ms, draw less.
      intervals.push(ms);
      if (intervals.length >= 60) {
        const median = intervals.sort((a, b) => a - b)[30]!;
        intervals.length = 0;
        if (warm++ > 0 && median > 20 && level < LEVELS.length - 1) {
          level++;
          host.setAttribute('data-gl-level', String(level));
          layout();
        }
      }
    }
    last = now;
    ptr.x += (ptr.tx - ptr.x) * 0.06;
    ptr.y += (ptr.ty - ptr.y) * 0.06;
    ptr.s += (ptr.ts - ptr.s) * 0.04;
    draw();
    raf = requestAnimationFrame(frame);
  }

  function still() {
    time = STILL_AT;
    ptr.s = 0;
    draw();
  }

  function update() {
    if (reduced.matches) {
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      if (res && !lost) still();
      return;
    }
    if (live()) {
      if (!raf) {
        last = 0;
        intervals.length = 0;
        warm = 0;
        raf = requestAnimationFrame(frame);
      }
    } else if (raf) {
      cancelAnimationFrame(raf);
      raf = 0;
    }
  }

  function start(): boolean {
    if (!build()) {
      free();
      return false;
    }
    layout();
    // The first frame now, so the canvas is never shown empty.
    if (reduced.matches) still();
    else draw();
    host.setAttribute('data-gl', 'on');
    update();
    return true;
  }

  // ---- lost and restored contexts; also how the GPU is handed back while off screen
  function onLost(e: Event) {
    e.preventDefault();
    lost = true;
    res = null;
    update();
    if (!released) host.setAttribute('data-gl', 'off');
  }
  function onRestored() {
    lost = false;
    released = false;
    if (!start()) host.setAttribute('data-gl', 'off');
  }

  const io = new IntersectionObserver(
    ([e]) => {
      onScreen = !!e?.isIntersecting;
      window.clearTimeout(releaseTimer);
      if (onScreen) {
        if (released && lost) loseExt?.restoreContext();
      } else if (loseExt && !lost) {
        // Off screen for a while: give the context back. It is restored on the way back.
        releaseTimer = window.setTimeout(() => {
          if (onScreen || lost) return;
          released = true;
          loseExt.loseContext();
        }, 4000);
      }
      update();
    },
    { rootMargin: '160px 0px' },
  );

  const relayout = () => {
    if (!res || lost) return;
    layout();
    if (reduced.matches) still();
    else if (!raf) draw();
  };
  const ro = new ResizeObserver(relayout);
  // The text settles after its entrance animation; measure the quiet zones again then.
  const late = window.setTimeout(relayout, 1300);

  canvas.addEventListener('webglcontextlost', onLost);
  canvas.addEventListener('webglcontextrestored', onRestored);
  document.addEventListener('visibilitychange', update);
  reduced.addEventListener('change', update);
  window.addEventListener('pointermove', onPointer, { passive: true });
  document.documentElement.addEventListener('pointerleave', onLeave);

  if (start()) {
    io.observe(canvas);
    ro.observe(host);
    void document.fonts?.ready.then(relayout);
  } else {
    host.setAttribute('data-gl', 'off');
  }

  return () => {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    window.clearTimeout(releaseTimer);
    window.clearTimeout(late);
    io.disconnect();
    ro.disconnect();
    canvas.removeEventListener('webglcontextlost', onLost);
    canvas.removeEventListener('webglcontextrestored', onRestored);
    document.removeEventListener('visibilitychange', update);
    reduced.removeEventListener('change', update);
    window.removeEventListener('pointermove', onPointer);
    document.documentElement.removeEventListener('pointerleave', onLeave);
    free();
    if (!gl.isContextLost()) loseExt?.loseContext();
    host.removeAttribute('data-gl');
    host.removeAttribute('data-gl-level');
  };
}
