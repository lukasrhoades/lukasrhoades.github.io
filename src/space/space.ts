import * as THREE from 'three';
import { WARP_FRAG } from '../shaders/warp';
import { SYSTEMS, type SystemNode } from '../core/data';
import { THEMES } from '../core/theme';
import { hashStr, mulberry32 } from '../core/rand';
import { easeInOutCubic } from '../core/tween';

// ---- motion constants ----------------------------------------------------
const DRIFT = 0.8;          // u/s — near stars stream past in ~75s
const WRAP_SPAN = 240;      // z-span of the star volume
const WRAP_HALF = 120;      // wrap once a star is 120u behind the camera
const STEER_DEAD = 0.12;    // cursor inside this (normalised) radius: view still
const MAX_YAW_RATE = 0.55;  // rad/s of turn at the extreme right/left edge
const MAX_PITCH_RATE = 0.38; // rad/s of tilt at the extreme top/bottom edge
const ROLL_CORRECT = 25.0;  // 1/s — how fast the scene's up re-aligns to the reference
const REF_RATE = 0.4;       // rad/s — max speed the reference itself may rotate
const ANCHOR_IN = 0.08;     // view-plane projection of world up below which the
const ANCHOR_OUT = 0.3;     //   reference detaches from world up (near the pole)


const LAYERS_FULL = [
  { cellH: 0.8, parallax: 0.62 }, { cellH: 0.58, parallax: 1.35 },
  { cellH: 0.44, parallax: 1.0 }, { cellH: 0.33, parallax: 0.75 },
  { cellH: 0.26, parallax: 0.48 },
];
const LAYERS_LOW = [
  { cellH: 0.8, parallax: 0.62 }, { cellH: 0.5, parallax: 1.35 },
  { cellH: 0.3, parallax: 0.8 },
];
const WRAP_CELLS = 2048;

export interface SpaceCallbacks {
  onJump: (node: SystemNode) => void;
  onHover: (node: SystemNode | null) => void;
  onSpeed?: (speed: number) => void;
}

export interface SpaceApi {
  /** Drive the warp: 0 = coast, 1 = lightspeed. quadOpacity fades the quad. */
  setWarp(speed: number, quadOpacity: number): void;
  /** Fade the star-system layer. */
  setSystemsAlpha(a: number, grow?: number): void;
  /** Steady pan so the system sits at screen centre, then onDone. */
  panToSystem(id: string, durMs: number, onDone?: () => void): void;
  focusOn(id: string): void;
  get jumping(): boolean;
  set jumping(v: boolean);
  getState(): { warpSpeed: number; quadOpacity: number; systemsAlpha: number; jumping: boolean; disposed: boolean; qualityIndex: number; hasCanvas: boolean; paused: boolean };
  getScreenPositions(): Record<string, { x: number; y: number; z: number }>;
  getHovered(): string | null;
  getCameraQ(): { x: number; y: number; z: number; w: number; vx: number; vy: number; vz: number; ux: number; uy: number; uz: number; steerX: number; steerY: number };
  /** One-hop reachable systems: everything else renders as plain stars. */
  setReachable(ids: Iterable<string>): void;
  /** Freeze the world (star map / palette open). */
  setPaused(p: boolean): void;
  /** Dev: set a clean, reproducible camera pose (pitch, yaw). */
  setPose(pitch: number, yaw: number): void;
  dispose(): void;
}

// ---- deterministic 3D starfield generation ------------------------------
interface StarField {
  pos: Float32Array;
  size: Float32Array;
  color: Float32Array;
  phase: Float32Array;
  count: number;
}

function generateStarfield(seed: number, lowPower: boolean): StarField {
  const rnd = mulberry32(seed);
  const pos: number[] = [];
  const size: number[] = [];
  const color: number[] = [];
  const phase: number[] = [];

  // Temperature ramp: cold blue-white, bone, warm amber.
  const temp = (t: number): [number, number, number] => {
    if (t < 0.5) {
      const k = t * 2;
      return [0.6 + 0.36 * k, 0.75 + 0.195 * k, 1.0 - 0.095 * k];
    }
    const k = (t - 0.5) * 2;
    return [0.96, 0.945 - 0.245 * k, 0.905 - 0.505 * k];
  };

  // Uniform-ish sphere shell, biased inward for depth density.
  const N_BG = lowPower ? 4600 : 11000;
  for (let i = 0; i < N_BG; i++) {
    const u = rnd(), v = rnd();
    const theta = 2 * Math.PI * u;
    const phi = Math.acos(2 * v - 1);
    const r = 36 + 200 * rnd() * rnd();
    let x = r * Math.sin(phi) * Math.cos(theta);
    let y = r * Math.cos(phi);
    let z = r * Math.sin(phi) * Math.sin(theta);
    // A faint tilted galactic band: a minority of stars, gaussian around a
    // plane rotated ~55deg off the camera axis — a dust lane, not a belt.
    if (rnd() < 0.16) {
      const g = (rnd() + rnd() + rnd() - 1.5) * 6;
      const tilt = 0.96; // ~55deg
      const ca = Math.cos(tilt), sa = Math.sin(tilt);
      const y2 = g * ca - z * sa;
      z = g * sa + z * ca;
      y = y2;
      const warm = 0.55 + 0.3 * rnd();
      const c = temp(warm);
      const b = (0.28 + 0.3 * rnd()) * (0.5 + 0.5 * rnd());
      color.push(c[0] * b, c[1] * b, c[2] * b);
      size.push((0.9 + 1.9 * rnd()) * 0.8);
      phase.push(rnd());
      pos.push(x, y, z);
      continue;
    }
    pos.push(x, y, z);
    const t = 0.08 + 0.84 * rnd();
    const c = temp(t);
    const b = 0.5 + 0.5 * rnd();
    color.push(c[0] * b, c[1] * b, c[2] * b);
    size.push(1.2 + 3.4 * rnd() * rnd());
    phase.push(rnd());
  }

  // Star clusters: sparse formations you can fly past.
  const N_CL = lowPower ? 4 : 6;
  for (let c = 0; c < N_CL; c++) {
    const u = rnd(), v = rnd();
    const theta = 2 * Math.PI * u;
    const phi = Math.acos(2 * v - 1);
    const rc = 70 + 90 * rnd();
    const cx = rc * Math.sin(phi) * Math.cos(theta);
    const cy = rc * Math.cos(phi);
    const cz = rc * Math.sin(phi) * Math.sin(theta);
    const members = Math.floor(30 + rnd() * 40);
    const warm = rnd() < 0.4;
    for (let m = 0; m < members; m++) {
      const gx = rnd() + rnd() + rnd() - 1.5; // independent gaussians per axis
      const gy = rnd() + rnd() + rnd() - 1.5;
      const gz = rnd() + rnd() + rnd() - 1.5;
      const spread = 6 + 10 * rnd();
      pos.push(cx + gx * spread, cy + gy * spread * 0.8, cz + gz * spread);
      const t = warm ? 0.35 + 0.5 * rnd() : 0.5 + 0.45 * rnd();
      const c = temp(t);
      const b = 0.65 + 0.35 * rnd();
      color.push(c[0] * b, c[1] * b, c[2] * b);
      size.push(1.8 + 3.2 * rnd() * rnd());
      phase.push(rnd());
    }
    // One bright member per cluster.
    pos.push(cx, cy, cz);
    const c = temp(warm ? 0.3 : 0.55);
    color.push(c[0], c[1], c[2]);
    size.push(5.2 + 3.2 * rnd());
    phase.push(rnd());
  }

  return {
    pos: new Float32Array(pos),
    size: new Float32Array(size),
    color: new Float32Array(color),
    phase: new Float32Array(phase),
    count: pos.length / 3,
  };
}

const POINT_VERT = `uniform float uPixelRatio;
uniform float uOpacity;
attribute float aSize;
attribute vec3 aColor;
attribute float aPhase;
varying vec3 vColor;
varying float vPhase;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  float dist = max(1.0, -mv.z);
  gl_PointSize = clamp(aSize * (120.0 / dist) * uPixelRatio, 0.6, 24.0);
  vColor = aColor;
  vPhase = aPhase;
  gl_Position = projectionMatrix * mv;
}`;

const POINT_FRAG = `precision mediump float;
uniform float uTime;
uniform float uOpacity;
uniform float uTwinkle;
varying vec3 vColor;
varying float vPhase;
void main() {
  float d = length(gl_PointCoord - 0.5);
  float a = smoothstep(0.5, 0.02, d);
  a = a * a * (1.35 - 0.35 * d);
  float tw = 1.0 + uTwinkle * 0.14 * sin(uTime * 1.6 + vPhase * 6.28318);
  gl_FragColor = vec4(vColor * (a * uOpacity * tw), 1.0);
}`;

export function createSpace(canvas: HTMLCanvasElement, cb: SpaceCallbacks): SpaceApi {
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const coarse = window.matchMedia('(pointer: coarse)').matches;
  const lowPower = coarse || Math.min(window.innerWidth, window.innerHeight) < 620;

  let disposed = false;
  let raf = 0;

  const gl = canvas.getContext('webgl2') ?? canvas.getContext('webgl');
  if (!gl) {
    document.body.classList.add('no-canvas');
    return { setWarp() {}, setSystemsAlpha() {}, panToSystem() {}, focusOn() {}, get jumping() { return false; }, set jumping(_v: boolean) {}, getState() { return { warpSpeed: 0, quadOpacity: 1, systemsAlpha: 1, jumping: false, disposed: true, qualityIndex: 0, hasCanvas: false, paused: false }; }, getScreenPositions() { return {}; }, getHovered() { return null; }, setReachable() {}, setPaused() {}, getCameraQ() { return { x: 0, y: 0, z: 0, w: 1, vx: 0, vy: 0, vz: -1, ux: 0, uy: 1, uz: 0, steerX: 0, steerY: 0 }; }, setPose() {}, dispose() {} };
  }

  const renderer = new THREE.WebGLRenderer({ canvas, context: gl, alpha: true, antialias: false, powerPreference: 'high-performance' });
  canvas.style.zIndex = '0';
  renderer.setClearColor(0x000000, 0);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

  function retire() {
    if (disposed) return;
    disposed = true;
    cancelAnimationFrame(raf);
    renderer.dispose();
    canvas.remove();
    document.body.classList.add('no-canvas');
  }

  const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 500);
  camera.rotation.order = 'YXZ';
  const scene = new THREE.Scene();

  // ---- warp quad (hyperspace only) ---------------------------------------
  const LAYERS = lowPower ? LAYERS_LOW : LAYERS_FULL;
  const periods = LAYERS.map((l) => WRAP_CELLS * l.cellH);
  const travelVec = new Float32Array(5);
  const warpUniforms = {
    uRes: { value: new THREE.Vector2(1, 1) },
    uTime: { value: 0 },
    uSpeed: { value: 0 },
    uTravel: { value: travelVec },
    uCenter: { value: new THREE.Vector2(0, 0) },
    uOpacity: { value: 1 },
    uStill: { value: still ? 1 : 0 },
  };
  const warpMat = new THREE.ShaderMaterial({
    vertexShader: `void main(){ gl_Position = vec4(position.xy, 0.999, 1.0); }`,
    fragmentShader: (lowPower ? '#define LOW_POWER 1\n' : '') + WARP_FRAG,
    uniforms: warpUniforms,
    depthTest: false,
    depthWrite: false,
    transparent: true,
  });
  const warpQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), warpMat);
  warpQuad.renderOrder = -10;
  warpQuad.frustumCulled = false;
  scene.add(warpQuad);

  // ---- 3D starfield -------------------------------------------------------
  const sf = generateStarfield(hashStr('lukasrhoades-galaxy-v1'), lowPower);
  const sfGeo = new THREE.BufferGeometry();
  sfGeo.setAttribute('position', new THREE.BufferAttribute(sf.pos, 3));
  sfGeo.setAttribute('aSize', new THREE.BufferAttribute(sf.size, 1));
  sfGeo.setAttribute('aColor', new THREE.BufferAttribute(sf.color, 3));
  sfGeo.setAttribute('aPhase', new THREE.BufferAttribute(sf.phase, 1));
  const sfUniforms = {
    uTime: { value: 0 },
    uPixelRatio: { value: 1 },
    uOpacity: { value: 1 },
    uTwinkle: { value: 1 },
  };
  const sfMat = new THREE.ShaderMaterial({
    vertexShader: POINT_VERT,
    fragmentShader: POINT_FRAG,
    uniforms: sfUniforms,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthTest: false,
    depthWrite: false,
  });
  const sfPoints = new THREE.Points(sfGeo, sfMat);
  sfPoints.renderOrder = -5;
  sfPoints.frustumCulled = false;
  scene.add(sfPoints);

  // ---- nebulas: volumetric-looking clouds of overlapping lobes ------------
  // Several rich systems, each built from many tinted additive lobes plus a
  // dark dust lane in front (silhouette) and a faint haze behind. Billboards
  // at 3D positions, so they parallax correctly as you move. The clouds are
  // seeded domain-warped fBm, generated once.
  const nebRnd = mulberry32(hashStr('nebula-v2'));
  const cloudTexA = makeNebulaTexture(hashStr('cloud-a'), 'wispy');
  const cloudTexB = makeNebulaTexture(hashStr('cloud-b'), 'knot');
  const dustTex = makeNebulaTexture(hashStr('dust-a'), 'filament');

  interface Sys {
    pos: [number, number, number];
    palette: string[];
    scale: number;
    lobes: number;
    dust: number;
    op: number;
  }
  const NEB_SYS: Sys[] = [
    { pos: [-10, 5, -118], palette: ['#e06aa8', '#7ae0c0', '#5f8ae0', '#e0a0d0'], scale: 95, lobes: 18, dust: 5, op: 0.26 },
    { pos: [16, -4, -150], palette: ['#5f8ae0', '#8ad8ff', '#9fb6e8', '#c0e0ff'], scale: 74, lobes: 13, dust: 3, op: 0.22 },
    { pos: [1, 9, -92], palette: ['#e0a06a', '#e07a8a', '#d0c090', '#e0b0a0'], scale: 62, lobes: 10, dust: 4, op: 0.24 },
  ];
  for (let si = 0; si < NEB_SYS.length; si++) {
    const sys = NEB_SYS[si]!;
    const cx = sys.pos[0], cy = sys.pos[1], cz = sys.pos[2];
    if (lowPower && si > 0) break;

    // Faint haze behind: a large, very soft glow giving the region colour.
    const haze = new THREE.Sprite(new THREE.SpriteMaterial({
      map: cloudTexB,
      color: new THREE.Color(sys.palette[0]!),
      transparent: true,
      opacity: 0.05,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: false,
    }));
    haze.position.set(cx, cy, cz);
    haze.scale.setScalar(sys.scale * 1.9);
    haze.renderOrder = -2;
    scene.add(haze);

    // Bright emission lobes: many overlapping soft clouds, varied tint + size.
    for (let i = 0; i < sys.lobes; i++) {
      const mat = new THREE.SpriteMaterial({
        map: i % 2 ? cloudTexA : cloudTexB,
        color: new THREE.Color(sys.palette[i % sys.palette.length]!),
        transparent: true,
        opacity: sys.op * (0.5 + 0.7 * nebRnd()),
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        depthTest: false,
      });
      const sp = new THREE.Sprite(mat);
      const ox = nebRnd(), oy = nebRnd(), oz = nebRnd();
      sp.position.set(
        cx + (ox - 0.5) * 2 * sys.scale * 0.45,
        cy + (oy - 0.5) * 2 * sys.scale * 0.4,
        cz + (oz - 0.5) * 2 * sys.scale * 0.45
      );
      const sc = sys.scale * (0.35 + nebRnd() * 0.8);
      sp.scale.setScalar(sc);
      sp.material.rotation = nebRnd() * Math.PI * 2;
      sp.renderOrder = 0;
      scene.add(sp);
    }

    // Dust lane in front: dark, normal-blended clouds that silhouette the glow.
    for (let i = 0; i < sys.dust; i++) {
      const mat = new THREE.SpriteMaterial({
        map: dustTex,
        color: new THREE.Color('#1a1210'), // near-black dust
        transparent: true,
        opacity: 0.35 + 0.3 * nebRnd(),
        blending: THREE.NormalBlending,
        depthWrite: false,
        depthTest: false,
      });
      const sp = new THREE.Sprite(mat);
      sp.position.set(
        cx + (nebRnd() - 0.5) * sys.scale * 0.7,
        cy + (nebRnd() - 0.5) * sys.scale * 0.7,
        cz + sys.scale * (0.3 + nebRnd() * 0.4) // pulled toward the camera
      );
      sp.scale.setScalar(sys.scale * (0.5 + nebRnd() * 0.6));
      sp.material.rotation = nebRnd() * Math.PI * 2;
      sp.renderOrder = 1;
      scene.add(sp);
    }
  }
  const glowTex = makeGlowTexture();
  const sprites = new Map<string, { node: SystemNode; sprite: THREE.Sprite; phase: number; baseScale: number }>();
  SYSTEMS.forEach((node, i) => {
    const t = THEMES[node.theme];
    const mat = new THREE.SpriteMaterial({
      map: glowTex,
      color: new THREE.Color(t.accent),
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const sprite = new THREE.Sprite(mat);
    const frac = node.size;
    const d = Math.hypot(...node.pos);
    const baseScale = 2 * d * Math.tan((60 * Math.PI) / 360) * frac;
    sprite.scale.setScalar(baseScale);
    sprite.position.set(...node.pos);
    scene.add(sprite);
    sprites.set(node.id, { node, sprite, phase: (i / SYSTEMS.length) * Math.PI * 2, baseScale });
  });

  // ---- persistent system markers (always visible, translucent) ------------
  const markersLayer = document.createElement('div');
  markersLayer.className = 'sys-markers';
  const markers = new Map<string, HTMLElement>();
  for (const id of sprites.keys()) {
    const el = document.createElement('div');
    el.className = 'sys-marker' + (sprites.get(id)!.node.type === 'hub' ? ' sys-marker--hub' : '');
    markersLayer.appendChild(el);
    markers.set(id, el);
  }
  document.body.appendChild(markersLayer);

  // ---- hover overlay (DOM ring that hugs the projected system) -----------
  const hoverLayer = document.createElement('div');
  hoverLayer.className = 'hover-layer';
  const ring = document.createElement('div');
  ring.className = 'jump-ring';
  const label = document.createElement('div');
  label.className = 'jump-label';
  hoverLayer.append(ring, label);
  document.body.appendChild(hoverLayer);
  let hoveredId: string | null = null;

  const screenPos = new THREE.Vector2();
  function project(id: string, out: THREE.Vector2): boolean {
    const e = sprites.get(id);
    if (!e) return false;
    const v = e.sprite.position.clone().project(camera);
    out.set(((v.x + 1) / 2) * window.innerWidth, ((-v.y + 1) / 2) * window.innerHeight);
    return v.z < 1 && v.z > -1;
  }

  function setHover(id: string | null) {
    if (id === hoveredId) return;
    hoveredId = id;
    const node = id ? sprites.get(id)?.node ?? null : null;
    if (node && id && reachable.has(id)) {
      label.textContent = 'Jump to \u00ab' + node.name + '\u00bb?';
      hoverLayer.classList.add('is-visible');
      hoverLayer.classList.toggle('is-hub', node.type === 'hub');
    } else {
      hoverLayer.classList.remove('is-visible');
    }
    if (still) refreshOverlays();
    cb.onHover(node);
  }

  // Hover with hysteresis: the ring engages at ~34px and only lets go at
  // ~72px, so it stays put while the view glides under a resting cursor —
  // sticky aiming without ever freezing the camera.
  function hitTest(x: number, y: number): string | null {
    // Keep the current hover while the pointer is within the wide radius.
    if (hoveredId && reachable.has(hoveredId)) {
      const e = sprites.get(hoveredId);
      if (e && project(hoveredId, screenPos)) {
        const d = Math.hypot(x - screenPos.x, y - screenPos.y);
        if (d < 72) return hoveredId;
      }
    }
    let best: string | null = null;
    let bestD = Infinity;
    for (const id of sprites.keys()) {
      if (!reachable.has(id)) continue;
      if (!project(id, screenPos)) continue;
      const d = Math.hypot(x - screenPos.x, y - screenPos.y);
      const limit = Math.max(34, sprites.get(id)!.node.size * 0.62 * window.innerHeight);
      if (d < limit && d < bestD) {
        best = id;
        bestD = d;
      }
    }
    return best;
  }

  // ---- steering: stateless quaternion free look ---------------------------
  // No yaw/pitch state, no bounds, no poles. The cursor steers the camera by
  // rotating it about its OWN local axes every frame, so the behaviour is
  // identical at any facing — there is no ceiling to cross and nothing to
  // invert. Pans are quaternion slerps: always the shortest rotation.
  const FWD = new THREE.Vector3(0, 0, -1);
  const qTmp = new THREE.Quaternion();
  const vTmp = new THREE.Vector3();
  let steerX = 0, steerY = 0; // normalised cursor position — sets the pan rates
  let lookFrozen = false; // during slerp pans only — hover never freezes
  // Roll cancellation state — hybrid reference.
  // Far from the poles the reference anchors to world up, so the scene is
  // always upright relative to the world. Within a small cone of vertical
  // the anchor fades out and parallel transport takes over (the camera's own
  // previous up, projected onto the view plane), which is continuous across
  // the pole — no flip. Past the pole the anchor re-engages and the
  // reference rights itself at a bounded rate: a slow, gentle rotation,
  // never a snap, never a lingering inverted scene.
  const worldUp = new THREE.Vector3(0, 1, 0);
  const upPrev = new THREE.Vector3(0, 1, 0);
  const refUp = new THREE.Vector3(0, 1, 0);
  const transportUp = new THREE.Vector3(0, 1, 0);
  const worldRef = new THREE.Vector3(0, 1, 0);
  const rightV = new THREE.Vector3();
  const upV = new THREE.Vector3();
  const basisM = new THREE.Matrix4();
  const qNoRoll = new THREE.Quaternion();

  const onPointerMove = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse') return;
    if (paused || jumping) return; // pages, overlays, and warps ignore the cursor
    steerX = (e.clientX / window.innerWidth) * 2 - 1;
    steerY = -((e.clientY / window.innerHeight) * 2 - 1);
    setHover(hitTest(e.clientX, e.clientY));
    // Hovering never freezes the view; the click hit-tests at its own
    // coordinates, so the ring and the jump always agree on press.
  };
  const onLeave = () => {
    setHover(null);
    steerX = 0;
    steerY = 0; // leaving the window stops the pan
  };

  const onClick = (e: MouseEvent) => {
    const t = e.target as HTMLElement | null;
    if (import.meta.env.DEV) (window as unknown as Record<string, unknown>).__lastClick = { x: e.clientX, y: e.clientY, t: t?.tagName ?? null, jumping, hovered: hoveredId };
    if (t && t.closest('button, a, input, [data-action], .palette')) return;
    if (jumping) return;
    const id = hitTest(e.clientX, e.clientY);
    setHover(id);
    if (id) {
      const node = sprites.get(id)?.node;
      if (node) cb.onJump(node);
    }
  };

  window.addEventListener('pointermove', onPointerMove, { passive: true });
  window.addEventListener('pointerleave', onLeave);
  window.addEventListener('click', onClick);

  /** Position the DOM markers and the hover ring for the current camera.
   *  Called every frame, and once under reduced motion (where the loop never
   *  runs) so the navigation affordances are still visible. */
  function refreshOverlays() {
    for (const [id, el] of markers) {
      const e = sprites.get(id);
      const reach = reachable.has(id);
      if (!e || systemsAlpha < 0.02 || !reach || !project(id, screenPos)) {
        el.style.opacity = '0';
        continue;
      }
      const rpx = Math.max(14, e.node.size * 0.5 * window.innerHeight);
      el.style.left = screenPos.x + 'px';
      el.style.top = screenPos.y + 'px';
      el.style.width = rpx * 2.6 + 'px';
      el.style.height = rpx * 2.6 + 'px';
      el.style.opacity = String(
        (id === hoveredId ? 0 : 0.4) * systemsAlpha * (jumping ? 0 : 1)
      );
    }
    if (hoveredId) {
      const e = sprites.get(hoveredId);
      if (e && project(hoveredId, screenPos)) {
        const center = e.sprite.position.clone().project(camera);
        const edge = e.sprite.position.clone().add(new THREE.Vector3(e.baseScale / 2, 0, 0)).project(camera);
        const rpx = Math.max(30, Math.hypot((edge.x - center.x) * window.innerWidth / 2, (edge.y - center.y) * window.innerHeight / 2) * 1.75);
        hoverLayer.style.left = screenPos.x + 'px';
        hoverLayer.style.top = screenPos.y + 'px';
        hoverLayer.style.setProperty('--r', rpx + 'px');
        hoverLayer.classList.add('is-placed');
      } else {
        hoverLayer.classList.remove('is-placed');
      }
    }
  }

  // ---- pan (jump alignment) -----------------------------------------------
  let panning = false;
  function panToSystem(id: string, durMs: number, onDone?: () => void) {
    const e = sprites.get(id);
    if (!e || panning) { onDone?.(); return; }
    const dir = e.sprite.position.clone().normalize();
    // Slerp is the shortest rotation between any two orientations — no matter
    // how far the view has wandered, the pan never loops the long way.
    const targetQ = new THREE.Quaternion().setFromUnitVectors(FWD, dir);
    if (targetQ.w < 0) {
      // Keep the slerp on the short arc (w >= 0 means angle <= 180deg).
      targetQ.x = -targetQ.x;
      targetQ.y = -targetQ.y;
      targetQ.z = -targetQ.z;
      targetQ.w = -targetQ.w;
    }
    const startQ = camera.quaternion.clone();
    panning = true;
    lookFrozen = true;
    const t0 = performance.now();
    const step = () => {
      if (disposed) return;
      const p = Math.min(1, (performance.now() - t0) / durMs);
      camera.quaternion.copy(startQ).slerp(targetQ, easeInOutCubic(p));
      if (p < 1) {
        raf2 = requestAnimationFrame(step);
      } else {
        panning = false;
        lookFrozen = false;
        onDone?.();
      }
    };
    cancelAnimationFrame(raf2);
    raf2 = requestAnimationFrame(step);
  }
  let raf2 = 0;

  function focusOn(id: string) {
    if (jumping || panning) return;
    panToSystem(id, 700);
  }

  // ---- frame state --------------------------------------------------------
  let travel = 0;
  let warpTravel = 0;
  let clock = 0;
  let last = performance.now();
  let warpSpeed = 0;
  let quadOpacity = 1;
  let systemsAlpha = 1;
  let systemsGrow = 1;
  let jumping = false;
  let visible = true;
  let onScreen = true;
  let paused = false;
  let reachable = new Set<string>();

  // ---- quality governor ---------------------------------------------------
  let quality = 1;
  const QUALITY_STEPS = [1, 0.75, 0.55, 0.4];
  let qualityIndex = 0;
  let slowFrames = 0;
  let fastFrames = 0;
  let emaMs = 16.7;

  // ---- sizing -------------------------------------------------------------
  function resize() {
    const parent = canvas.parentElement ?? canvas;
    const w = parent.clientWidth || window.innerWidth;
    const h = parent.clientHeight || window.innerHeight;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    const maxPixels = (lowPower ? 1_150_000 : 2_600_000) * quality;
    let dpr = Math.min(window.devicePixelRatio || 1, 2) * Math.sqrt(quality);
    const wanted = w * h * dpr * dpr;
    if (wanted > maxPixels) dpr *= Math.sqrt(maxPixels / wanted);
    dpr = Math.max(dpr, 0.4);
    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h, false);
    warpUniforms.uRes.value.set(w * dpr, h * dpr);
    sfUniforms.uPixelRatio.value = dpr;
  }

  // ---- main loop ----------------------------------------------------------
  function frame(now: number) {
    raf = 0;
    if (disposed) return;
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    clock += dt;
    const t0 = performance.now();

    // Forward drift: stars stream toward and past the camera. A star wraps
    // only once it is well behind the camera (WRAP_HALF), so the back
    // hemisphere stays full of stars — the sky never empties behind you.
    travel += DRIFT * dt;
    const posAttr = sfGeo.getAttribute('position') as THREE.BufferAttribute;
    let wrapped = false;
    for (let i = 0; i < sf.count; i++) {
      const z = posAttr.getZ(i) - travel;
      if (z > WRAP_HALF) {
        posAttr.setZ(i, posAttr.getZ(i) - WRAP_SPAN);
        wrapped = true;
      }
    }
    if (wrapped) posAttr.needsUpdate = true;

    // Rate-based steering: the cursor position sets the pan rate in
    // screen space — rotate about the camera's own local axes, so cursor
    // up always pans up, cursor right always pans right, and corners pan
    // diagonally, at any orientation. A dead zone at the centre keeps a
    // resting cursor perfectly still; outside it the rate is proportional
    // to how far out the cursor sits, which is what makes holding the edge
    // keep turning. Switching directions re-targets instantly: the rate is
    // a pure function of the current position, nothing carries over.
    if (!lookFrozen && !paused && !jumping && !still) {
      const ax = Math.abs(steerX) - STEER_DEAD;
      const ay = Math.abs(steerY) - STEER_DEAD;
      const yawRate = ax > 0 ? -Math.sign(steerX) * (ax / (1 - STEER_DEAD)) * MAX_YAW_RATE : 0;
      const pitchRate = ay > 0 ? Math.sign(steerY) * (ay / (1 - STEER_DEAD)) * MAX_PITCH_RATE : 0;
      if (yawRate !== 0) {
        vTmp.set(0, 1, 0).applyQuaternion(camera.quaternion);
        qTmp.setFromAxisAngle(vTmp, yawRate * dt);
        camera.quaternion.multiply(qTmp);
      }
      if (pitchRate !== 0) {
        vTmp.set(1, 0, 0).applyQuaternion(camera.quaternion);
        qTmp.setFromAxisAngle(vTmp, pitchRate * dt);
        camera.quaternion.multiply(qTmp);
      }
    }

    // Roll cancellation: align the camera's up to a hybrid reference.
    // Only roll changes — the view direction is untouched. Holding a corner
    // is one smooth glide; swapping sides never inverts the scene.
    if (!still && !jumping) {
      const viewDir = vTmp.set(0, 0, -1).applyQuaternion(camera.quaternion).clone();
      // Parallel transport of the previous up (continuous at the pole) and
      // the world-up projection (upright far from the pole).
      transportUp.copy(upPrev).addScaledVector(viewDir, -upPrev.dot(viewDir));
      worldRef.copy(worldUp).addScaledVector(viewDir, -worldUp.dot(viewDir));
      const pLen = worldRef.length();
      let target: THREE.Vector3;
      if (transportUp.lengthSq() < 1e-10 || pLen < 1e-8) {
        target = refUp; // degenerate: hold the current reference
      } else {
        transportUp.normalize();
        worldRef.normalize();
        const anchor = Math.min(1, Math.max(0, (pLen - ANCHOR_IN) / (ANCHOR_OUT - ANCHOR_IN)));
        target = transportUp.clone().lerp(worldRef, anchor).normalize();
      }
      // Move the reference toward its target at a bounded angular speed.
      const ang = refUp.angleTo(target);
      if (ang > 1e-4) {
        refUp.lerp(target, Math.min(1, (REF_RATE * dt) / ang)).normalize();
      }
      // Align the camera's up to the reference, rate-limited so even a
      // large correction after a jump-pan is a gentle rotation.
      rightV.copy(viewDir).cross(refUp);
      // Guard: if the reference went (near-)parallel to the view — possible
      // right after a fast slerp pan — the basis is degenerate and the cross
      // is zero; normalizing it would produce NaN and poison every quaternion.
      // Skip the correction for that frame and let the reference re-settle.
      if (rightV.lengthSq() < 1e-8) {
        camera.quaternion.normalize();
        upPrev.copy(new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion));
        upPrev.addScaledVector(viewDir, -upPrev.dot(viewDir));
        upPrev.normalize();
      } else {
        rightV.normalize();
        upV.copy(rightV).cross(viewDir).normalize();
        basisM.makeBasis(rightV, upV, viewDir.clone().negate());
        qNoRoll.setFromRotationMatrix(basisM);
        const corrAng = camera.quaternion.angleTo(qNoRoll);
        const corrStep = Math.min(1 - Math.exp(-dt * ROLL_CORRECT), (REF_RATE * dt) / Math.max(corrAng, 1e-6));
        camera.quaternion.slerp(qNoRoll, corrStep);
        camera.quaternion.normalize();
        upPrev.copy(upV);
      }
    }

    // Warp crossfade: the quad fades in as speed rises; the 3D field recedes.
    const warpMix = Math.min(1, Math.max(0, (warpSpeed - 0.02) / 0.1));
    warpUniforms.uTime.value = clock;
    warpUniforms.uSpeed.value = warpSpeed;
    warpUniforms.uOpacity.value = quadOpacity * warpMix;
    (warpUniforms.uCenter.value as THREE.Vector2).set(0, 0);
    // Warp field travel (log-radius units), independent of the 3D drift.
    warpTravel += (0.055 + Math.pow(warpSpeed, 1.45) * 3.0) * dt;
    for (let i = 0; i < LAYERS.length; i++) {
      travelVec[i] = (warpTravel * LAYERS[i]!.parallax) % periods[i]!;
    }
    sfUniforms.uTime.value = clock;
    sfUniforms.uOpacity.value = 1 - warpMix;
    sfUniforms.uTwinkle.value = (1 - Math.min(1, warpSpeed * 2)) * (still ? 0 : 1);

    // Systems: pulse at rest, fade+shrink under warp. One-hop systems stay
    // bright; the rest read as ordinary stars until they become reachable.
    for (const e of sprites.values()) {
      const pulse = (still ? 1 : 1 + 0.05 * Math.sin(clock * 0.8 + e.phase)) * systemsGrow;
      const reach = reachable.has(e.node.id) ? 1 : 0.45;
      e.sprite.material.opacity = systemsAlpha * (0.82 + 0.18 * pulse) * reach;
      e.sprite.scale.setScalar(e.baseScale * pulse);
    }

    refreshOverlays();

    renderer.render(scene, camera);

    cb.onSpeed?.(warpSpeed);

    // Governor.
    const frameMs = performance.now() - t0;
    emaMs += (frameMs - emaMs) * 0.08;
    if (emaMs > 42) slowFrames++;
    else if (slowFrames > 0) slowFrames--;
    if (emaMs < 22) fastFrames++;
    else fastFrames = 0;
    if (slowFrames >= 90 && qualityIndex < QUALITY_STEPS.length - 1) {
      qualityIndex++;
      quality = QUALITY_STEPS[qualityIndex]!;
      slowFrames = 0;
      resize();
    } else if (slowFrames >= 240 && qualityIndex >= QUALITY_STEPS.length - 1) {
      retire();
      return;
    } else if (fastFrames >= 1500 && qualityIndex > 0) {
      qualityIndex--;
      quality = QUALITY_STEPS[qualityIndex]!;
      fastFrames = 0;
      resize();
    }

    if (running()) raf = requestAnimationFrame(frame);
  }

  function running() {
    return visible && onScreen && !disposed && !paused;
  }

  const onVisibility = () => {
    visible = !document.hidden;
    last = performance.now();
    sync();
  };
  document.addEventListener('visibilitychange', onVisibility);
  const io = new IntersectionObserver(([e]) => {
    onScreen = !!e?.isIntersecting;
    last = performance.now();
    sync();
  });
  io.observe(canvas);
  const ro = new ResizeObserver(() => { resize(); if (still) renderStill(); });
  ro.observe(canvas.parentElement ?? canvas);

  function sync() {
    if (!running()) return;
    if (!raf) raf = requestAnimationFrame(frame);
  }

  function renderStill() {
    warpTravel = 4.1;
    for (let i = 0; i < LAYERS.length; i++) travelVec[i] = (warpTravel * LAYERS[i]!.parallax) % periods[i]!;
    sfUniforms.uTime.value = 0;
    sfUniforms.uOpacity.value = 1;
    sfUniforms.uTwinkle.value = 0;
    warpUniforms.uSpeed.value = 0;
    warpUniforms.uOpacity.value = 0;
    renderer.render(scene, camera);
    refreshOverlays();
  }

  if (still) {
    resize();
    renderStill();
  } else {
    resize();
    raf = requestAnimationFrame(frame);
  }

  return {
    setWarp(speed, opacity) {
      warpSpeed = speed;
      quadOpacity = opacity;
    },
    setSystemsAlpha(a, grow = 1) {
      systemsAlpha = a;
      systemsGrow = grow;
      if (still) refreshOverlays();
    },
    panToSystem,
    focusOn,
    get jumping() {
      return jumping;
    },
    set jumping(v: boolean) {
      jumping = v;
      if (v) setHover(null); // the ring must not ride above the warp
    },
    getState() {
      let rollDeg = 0;
      if (!still) {
        const v = camera.getWorldDirection(new THREE.Vector3());
        const camUp = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion);
        const p = new THREE.Vector3().copy(upPrev).addScaledVector(v, -upPrev.dot(v));
        if (p.lengthSq() > 1e-8) {
          p.normalize();
          rollDeg = (Math.acos(Math.min(1, Math.max(-1, camUp.dot(p)))) * 180) / Math.PI;
        }
      }
      return {
        warpSpeed, quadOpacity, systemsAlpha, jumping, disposed,
        qualityIndex, hasCanvas: !!document.querySelector('canvas#space-canvas'), paused,
        rollDeg,
      };
    },
    getScreenPositions() {
      const out: Record<string, { x: number; y: number; z: number }> = {};
      for (const id of sprites.keys()) {
        const v = sprites.get(id)!.sprite.position.clone().project(camera);
        out[id] = {
          x: ((v.x + 1) / 2) * window.innerWidth,
          y: ((-v.y + 1) / 2) * window.innerHeight,
          z: v.z,
        };
      }
      return out;
    },
    getHovered() {
      return hoveredId;
    },
    getCameraQ() {
      const q = camera.quaternion;
      const v = camera.getWorldDirection(new THREE.Vector3());
      const u = new THREE.Vector3(0, 1, 0).applyQuaternion(q);
      return { x: q.x, y: q.y, z: q.z, w: q.w, vx: v.x, vy: v.y, vz: v.z, ux: u.x, uy: u.y, uz: u.z, steerX, steerY };
    },
    setReachable(ids: Iterable<string>) {
      reachable = new Set(ids);
      if (still) refreshOverlays();
    },
    setPaused(p: boolean) {
      paused = p;
      if (p) setHover(null); // no ring over pages or overlays
      if (still) refreshOverlays();
      sync();
    },
    setPose(pitch: number, yaw: number) {
      camera.quaternion.setFromEuler(new THREE.Euler(pitch, yaw, 0, 'YXZ'));
      camera.quaternion.normalize();
      upPrev.copy(new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion));
      refUp.copy(upPrev);
      refreshOverlays();
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(raf);
      cancelAnimationFrame(raf2);
      io.disconnect();
      ro.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerleave', onLeave);
      window.removeEventListener('click', onClick);
      markersLayer.remove();
      hoverLayer.remove();
      renderer.dispose();
    },
  };
}

// Procedural cloud texture via seeded domain-warped value-noise fBm. Kind
// shapes the cloud: 'wispy' (broad streaky), 'knot' (dense bulge), 'filament'
// (thin dark lanes). White RGB + alpha, so a SpriteMaterial colour tints it,
// and alpha drives both additive glow and normal-blend dust density.
function makeNebulaTexture(seed: number, kind: 'wispy' | 'knot' | 'filament'): THREE.Texture {
  const size = 176;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  const rnd = mulberry32(seed);

  const G = 7;
  const grid = new Float32Array((G + 1) * (G + 1));
  for (let i = 0; i < grid.length; i++) grid[i] = rnd();
  const noise = (u: number, v: number) => {
    u = ((u % 1) + 1) % 1;
    v = ((v % 1) + 1) % 1;
    const x0 = Math.floor(u * G);
    const y0 = Math.floor(v * G);
    const fx = u * G - x0;
    const fy = v * G - y0;
    const s = (a: number, b: number) => grid[(y0 + b) * (G + 1) + (x0 + a)];
    const ux = fx * fx * (3 - 2 * fx);
    const uy = fy * fy * (3 - 2 * fy);
    return (s(0, 0) * (1 - ux) + s(1, 0) * ux) * (1 - uy) + (s(0, 1) * (1 - ux) + s(1, 1) * ux) * uy;
  };
  const fbm = (x: number, y: number) => {
    let v = 0;
    let amp = 0.5;
    let fx = x;
    let fy = y;
    for (let o = 0; o < 4; o++) {
      v += amp * noise(fx, fy);
      amp *= 0.5;
      fx *= 2.07;
      fy *= 2.07;
    }
    return v;
  };
  const smooth = (a: number, b: number, x: number) => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const nx = x / size;
      const ny = y / size;
      // Domain warp -> organic wispy structure.
      const w1 = fbm(nx * 3 + 7.3, ny * 3 + 1.2);
      const w2 = fbm(nx * 3 - 4.2, ny * 3 + 5.6);
      const qx = nx + 0.27 * w1;
      const qy = ny + 0.27 * w2;
      const cloud = fbm(qx * 2.3 + seed, qy * 2.3 + seed);
      let a: number;
      if (kind === 'knot') a = smooth(0.42, 0.62, cloud);
      else if (kind === 'wispy') a = smooth(0.34, 0.72, cloud) * (0.6 + 0.4 * Math.sin(nx * 9 + seed));
      else a = smooth(0.2, 0.85, cloud) * Math.pow(fbm(nx * 0.7, ny * 0.7), 1.6);
      // Radial fade so the tile doesn't show hard edges.
      const dx = nx - 0.5;
      const dy = ny - 0.5;
      const rr = Math.hypot(dx, dy) * 2;
      a *= smooth(1.05, 0.35, rr);
      const i = (y * size + x) * 4;
      img.data[i] = 255;
      img.data[i + 1] = 255;
      img.data[i + 2] = 255;
      img.data[i + 3] = Math.floor(Math.min(1, a * 1.1) * 255);
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

function makeGlowTexture(): THREE.Texture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.18, 'rgba(255,255,255,0.85)');
  g.addColorStop(0.4, 'rgba(255,255,255,0.28)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}