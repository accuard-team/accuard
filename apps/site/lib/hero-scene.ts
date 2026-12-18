import * as THREE from 'three';
import { LOGO_PATH } from '../components/Logo.tsx';

/**
 * The hero's 3D scene: the Accuard mark as three solid pieces turning inside a shield, with
 * transactions streaming at it from the left. Most pass through and turn mint; some hit the
 * shield, turn red and fall away. The pieces fly together on load, lean towards the pointer
 * and drift apart as the page scrolls.
 *
 * `anchor` is an element in the page's flow: the mark is drawn where it sits and at its size,
 * so the layout decides the composition and the scene follows it.
 */
const MINT = 0x00dea3;
const RED = 0xf0584c;
const CHALK = 0xcfe6dc;
const SHIELD = 2.35;

type Stream = {
  x: number;
  y: number;
  z: number;
  /** Where on the shield it is heading. */
  ty: number;
  tz: number;
  speed: number;
  len: number;
  blocked: boolean;
  /** 0 flying in, 1 passed, 2 bounced. */
  state: 0 | 1 | 2;
  life: number;
};

/** The mark's path is three closed outlines of absolute points. */
function shapes(): THREE.Shape[] {
  return LOGO_PATH.split('M')
    .filter(Boolean)
    .map((part) => {
      const n = (part.match(/-?\d+(\.\d+)?/g) ?? []).map(Number);
      const s = new THREE.Shape();
      for (let i = 0; i + 1 < n.length; i += 2) {
        const x = (n[i]! - 50) / 50;
        const y = (50 - n[i + 1]!) / 50;
        if (i === 0) s.moveTo(x, y);
        else s.lineTo(x, y);
      }
      s.closePath();
      return s;
    });
}

export function mountHeroScene(
  host: HTMLElement,
  canvas: HTMLCanvasElement,
  anchor: HTMLElement,
  /** `scroll: false` keeps the pieces together however far the page has moved. */
  opts: { scroll?: boolean } = {},
): () => void {
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const small = matchMedia('(max-width: 899.98px)').matches;

  let renderer: THREE.WebGLRenderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
  } catch {
    return () => {};
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, small ? 1.5 : 2));
  renderer.setClearColor(0x000000, 0);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 100);
  camera.position.set(0, 0, 11);

  scene.add(new THREE.AmbientLight(0x7fffe0, 0.5));
  const key = new THREE.DirectionalLight(0xffffff, 2.4);
  key.position.set(-3, 4, 6);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0x8affea, 1.6);
  rim.position.set(4, -2, -5);
  scene.add(rim);
  const glow = new THREE.PointLight(MINT, 14, 12);
  glow.position.set(0, 0, 2.4);
  scene.add(glow);

  // Everything that sits where the anchor is.
  const rig = new THREE.Group();
  scene.add(rig);
  const mark = new THREE.Group();
  rig.add(mark);

  const solid = new THREE.MeshPhysicalMaterial({
    color: MINT,
    metalness: 0.35,
    roughness: 0.22,
    clearcoat: 1,
    clearcoatRoughness: 0.2,
    emissive: 0x00785a,
    emissiveIntensity: 0.55,
  });
  const edge = new THREE.LineBasicMaterial({ color: 0xb8ffe9, transparent: true, opacity: 0.7 });
  const disposables: { dispose: () => void }[] = [solid, edge];

  const pieces = shapes().map((shape) => {
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: 0.26,
      bevelEnabled: true,
      bevelThickness: 0.035,
      bevelSize: 0.03,
      bevelSegments: 3,
    });
    geo.translate(0, 0, -0.13);
    geo.computeBoundingBox();
    const c = new THREE.Vector3();
    geo.boundingBox!.getCenter(c);
    const dir = new THREE.Vector3(c.x, c.y, 0).normalize();
    const mesh = new THREE.Mesh(geo, solid);
    const lines = new THREE.LineSegments(new THREE.EdgesGeometry(geo, 30), edge);
    mesh.add(lines);
    mark.add(mesh);
    disposables.push(geo, lines.geometry);
    return { mesh, dir };
  });
  mark.scale.setScalar(1.6);

  // The shield: a faceted dome of lines, a ring, and lights on its corners.
  const domeGeo = new THREE.IcosahedronGeometry(SHIELD, 2);
  const domeLines = new THREE.WireframeGeometry(domeGeo);
  const domeMat = new THREE.LineBasicMaterial({ color: MINT, transparent: true, opacity: 0.13 });
  const dome = new THREE.LineSegments(domeLines, domeMat);
  rig.add(dome);
  const dotsMat = new THREE.PointsMaterial({
    color: 0x9dffe2,
    size: 0.045,
    transparent: true,
    opacity: 0.75,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const dots = new THREE.Points(domeGeo, dotsMat);
  rig.add(dots);
  const ringGeo = new THREE.TorusGeometry(SHIELD * 1.16, 0.006, 8, 160);
  const ringMat = new THREE.MeshBasicMaterial({ color: MINT, transparent: true, opacity: 0.45 });
  const ring = new THREE.Mesh(ringGeo, ringMat);
  ring.rotation.x = Math.PI / 2.25;
  rig.add(ring);
  const ring2 = new THREE.Mesh(ringGeo, ringMat);
  ring2.rotation.set(Math.PI / 1.7, 0.6, 0);
  ring2.scale.setScalar(1.12);
  rig.add(ring2);
  disposables.push(domeGeo, domeLines, domeMat, dotsMat, ringGeo, ringMat);

  // Transactions: streaks, two points each, coloured per point.
  const COUNT = small ? 150 : 420;
  const pos = new Float32Array(COUNT * 6);
  const col = new Float32Array(COUNT * 6);
  const streamGeo = new THREE.BufferGeometry();
  streamGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  streamGeo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const streamMat = new THREE.LineBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0.9,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const streamLines = new THREE.LineSegments(streamGeo, streamMat);
  streamLines.frustumCulled = false;
  rig.add(streamLines);
  disposables.push(streamGeo, streamMat);

  const cMint = new THREE.Color(MINT);
  const cRed = new THREE.Color(RED);
  const cChalk = new THREE.Color(CHALK);
  let reach = 12;
  const spawn = (s: Stream, anywhere: boolean) => {
    s.x = anywhere ? -reach + Math.random() * reach * 2 : -reach - Math.random() * 4;
    s.y = (Math.random() - 0.5) * 5.2;
    s.z = (Math.random() - 0.5) * 4;
    const a = Math.random() * Math.PI * 2;
    const r = Math.sqrt(Math.random()) * SHIELD * 0.9;
    s.ty = Math.cos(a) * r;
    s.tz = Math.sin(a) * r * 0.6;
    s.speed = 3.4 + Math.random() * 4.6;
    s.len = 0.7 + Math.random() * 2.2;
    s.blocked = Math.random() < 0.3;
    s.state = 0;
    s.life = 1;
    if (anywhere && s.x > -SHIELD) {
      s.state = 1;
      s.blocked = false;
    }
  };
  const streams: Stream[] = Array.from({ length: COUNT }, () => {
    const s = {} as Stream;
    spawn(s, true);
    return s;
  });

  // Layout: draw the mark where the anchor sits, at the anchor's size.
  let w = 0;
  let h = 0;
  const base = new THREE.Vector3();
  const layout = () => {
    const box = host.getBoundingClientRect();
    w = Math.max(1, box.width);
    h = Math.max(1, box.height);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    const view = 2 * Math.tan((camera.fov * Math.PI) / 360) * camera.position.z;
    const perPx = view / h;
    const a = anchor.getBoundingClientRect();
    base.set(
      (a.left + a.width / 2 - box.left - w / 2) * perPx,
      (h / 2 - (a.top + a.height / 2 - box.top)) * perPx,
      0,
    );
    const size = (Math.min(a.width, a.height) * perPx) / (SHIELD * 2 * 0.92);
    rig.scale.setScalar(size);
    reach = (view * camera.aspect) / 2 / size + 2;
  };
  layout();
  const ro = new ResizeObserver(layout);
  ro.observe(host);
  ro.observe(anchor);

  // Pointer: the rig leans towards it.
  const lean = { x: 0, y: 0, tx: 0, ty: 0 };
  const onMove = (e: PointerEvent) => {
    lean.tx = (e.clientX / window.innerWidth - 0.5) * 2;
    lean.ty = (e.clientY / window.innerHeight - 0.5) * 2;
  };
  window.addEventListener('pointermove', onMove, { passive: true });

  let seen = true;
  const io = new IntersectionObserver(([e]) => (seen = !!e?.isIntersecting));
  io.observe(host);

  let hit = 0;
  let raf = 0;
  let last = performance.now();
  let t = 0;
  const frame = (now: number) => {
    raf = requestAnimationFrame(frame);
    if (!seen || document.hidden) {
      last = now;
      return;
    }
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    t += dt;
    draw(dt);
  };

  const draw = (dt: number) => {
    const scroll =
      opts.scroll === false ? 0 : Math.min(1, Math.max(0, window.scrollY / Math.max(1, h * 0.8)));
    const intro = still ? 1 : 1 - Math.pow(1 - Math.min(1, t / 1.9), 4);

    lean.x += (lean.tx - lean.x) * Math.min(1, dt * 3);
    lean.y += (lean.ty - lean.y) * Math.min(1, dt * 3);
    rig.position.set(base.x, base.y + Math.sin(t * 0.8) * 0.06 * rig.scale.x, 0);
    rig.rotation.set(lean.y * 0.28, lean.x * 0.42, 0);

    // The mark: flies together, breathes, and parts as the page scrolls.
    const apart = (1 - intro) * 3.2 + scroll * 1.5 + Math.sin(t * 1.3) * 0.025 + 0.03;
    mark.rotation.y = Math.sin(t * 0.55) * 0.5 + (1 - intro) * Math.PI * 1.5;
    mark.rotation.x = Math.sin(t * 0.4) * 0.14;
    mark.rotation.z = (1 - intro) * -1.2;
    pieces.forEach((p, i) => {
      p.mesh.position.copy(p.dir).multiplyScalar(apart);
      p.mesh.position.z = Math.sin(t * 1.1 + i * 2.1) * 0.07 + (1 - intro) * (i - 1) * 2;
      p.mesh.rotation.y = (1 - intro) * (i + 1) * 1.4 + scroll * (i - 1) * 0.7;
    });

    dome.rotation.y = t * 0.11;
    dome.rotation.x = t * 0.05;
    dots.rotation.copy(dome.rotation);
    ring.rotation.z = t * 0.25;
    ring2.rotation.z = -t * 0.18;
    hit = Math.max(0, hit - dt * 2.4);
    domeMat.opacity = (0.11 + hit * 0.3) * intro;
    domeMat.color.copy(cMint).lerp(cRed, Math.min(1, hit * 1.4));
    dotsMat.opacity = 0.75 * intro;
    ringMat.opacity = 0.45 * intro;
    glow.intensity = 14 + hit * 16;
    streamMat.opacity = 0.9 * intro * (1 - scroll * 0.6);

    for (let i = 0; i < COUNT; i++) {
      const s = streams[i]!;
      let vx = s.speed;
      if (s.state === 0) {
        // Bend towards its point on the shield as it nears.
        const near = Math.min(1, Math.max(0, (s.x + reach) / (reach - SHIELD)));
        s.y += (s.ty - s.y) * dt * near * 1.6;
        s.z += (s.tz - s.z) * dt * near * 1.6;
        if (s.x * s.x + s.y * s.y + s.z * s.z < SHIELD * SHIELD && s.x < 0) {
          if (s.blocked) {
            s.state = 2;
            hit = Math.min(1, hit + 0.22);
          } else s.state = 1;
        }
      }
      if (s.state === 2) {
        vx = -s.speed * 0.55;
        s.y -= dt * 1.5;
        s.life -= dt * 1.5;
      }
      s.x += vx * dt;
      if (s.x > reach || s.life <= 0) spawn(s, false);

      const c = s.state === 2 ? cRed : s.state === 1 ? cMint : cChalk;
      const bright = (s.state === 0 ? 0.5 : 1.15) * s.life;
      const tail = s.state === 2 ? s.len * 0.5 : -s.len;
      const o = i * 6;
      pos[o] = s.x;
      pos[o + 1] = s.y;
      pos[o + 2] = s.z;
      pos[o + 3] = s.x + tail;
      pos[o + 4] = s.y;
      pos[o + 5] = s.z;
      col[o] = c.r * bright;
      col[o + 1] = c.g * bright;
      col[o + 2] = c.b * bright;
      col[o + 3] = 0;
      col[o + 4] = 0;
      col[o + 5] = 0;
    }
    streamGeo.attributes.position!.needsUpdate = true;
    streamGeo.attributes.color!.needsUpdate = true;

    renderer.render(scene, camera);
  };

  if (still) draw(0);
  else raf = requestAnimationFrame(frame);
  host.setAttribute('data-gl', 'on');

  return () => {
    cancelAnimationFrame(raf);
    ro.disconnect();
    io.disconnect();
    window.removeEventListener('pointermove', onMove);
    disposables.forEach((d) => d.dispose());
    renderer.dispose();
    host.removeAttribute('data-gl');
  };
}
