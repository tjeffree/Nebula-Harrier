// Scenery, sculpted upright from y = 0. White surfaces take the biome rock
// colour at runtime; `mark` areas take the per-instance foliage tint.
import { Sculpt, Sheet, noise3, fbm3, ridged3 } from './sdf.mjs';

const S = [-1, 1];
const TAU = Math.PI * 2;
const lerp = (a, b, t) => a + (b - a) * t;
const ROCK = { col: 0xffffff, rough: 0.92 };
const GREEN = { mark: 1, col: 0xffffff, rough: 0.95, fibre: 1 };
/** Deterministic per-model randomness. */
const rand = (seed) => { let a = seed * 7919; return () => { a = (Math.imul(a ^ (a >>> 15), 2246822519) + 0x6d2b79f5) | 0; return ((a ^ (a >>> 13)) >>> 0) / 4294967296; }; };

/** Weathered strata: stepped ledges, vertical gullies and chipped edges. */
const strata = (amp, f, seed) => (x, y, z) => {
  // Beds of uneven thickness that tilt slightly and fade in and out round the face.
  const yy = y + 0.12 * x + 1.1 * noise3(seed, y * 0.55, seed) + 0.3 * noise3(x * 0.6 + seed, y * 0.2, z * 0.6);
  const st = yy * f * 0.8;
  const fr = st - Math.floor(st);
  const ledge = (fr < 0.86 ? fr / 0.86 : (1 - fr) / 0.14) - 0.5;
  const on = Math.max(0, 0.55 + 0.9 * noise3(x * 0.7, y * 0.5 + seed, z * 0.7));
  return -amp * (0.38 * on * ledge + 1.25 * fbm3(x * 0.75 + seed, y * 0.4, z * 0.75, 5) + 0.95 * (ridged3(x * 0.95, y * 0.16 + seed, z * 0.95, 4) - 0.55));
};
const crag = (amp, f, seed) => (x, y, z) => amp * (0.55 - ridged3(x * f + seed, y * f, z * f, 4)) * 1.6;

export function spire(v) {
  const s = new Sculpt(0.075, 2600, { k: 0.4, slack: 0.5 });
  const o = { ...ROCK, disp: strata(0.3, 1.15, 3 + v * 11) };
  if (v === 0) {
    s.cone([0, -0.5, 0], [0.1, 5.7, 0], 1.25, 0.72, o);
    s.cone([0.9, -0.5, 0.3], [0.65, 2.6, 0.2], 0.75, 0.35, o);
    s.ellipsoid([0.12, 5.75, 0], [0.95, 0.42, 0.9], o);
  } else {
    s.cone([-0.35, -0.5, 0], [-0.3, 4.4, 0.1], 1.0, 0.62, o);
    s.cone([0.75, -0.5, -0.1], [0.55, 6.1, 0], 0.85, 0.42, o);
    s.ellipsoid([-0.3, 4.4, 0.1], [0.85, 0.35, 0.8], o);
  }
  const r = rand(5 + v);
  for (let i = 0; i < 6; i++) { const a = r() * TAU, d = 1.3 + r() * 0.7; s.ellipsoid([Math.cos(a) * d, 0.05, Math.sin(a) * d], [0.3 + r() * 0.35, 0.25 + r() * 0.2, 0.3 + r() * 0.3], { ...ROCK, col: 0xd8d0c8, disp: crag(0.14, 1.6, i) }); }
  return [s];
}

export function stack(v) {
  const s = new Sculpt(0.085, 3200, { k: 0.4, slack: 0.5 });
  const o = { ...ROCK, disp: strata(0.34, 0.95, 21 + v * 7) };
  const top = v ? 6.0 : 7.6;
  s.cone([0, -2.5, 0], [0.12, top - 0.4, 0], v ? 1.75 : 1.4, v ? 1.35 : 0.95, o);
  s.cone([0, -2.5, 0], [0, 0.6, 0], 2.0, 1.3, o);
  if (v) s.cone([1.7, -2.5, 0.4], [1.55, 3.2, 0.3], 0.85, 0.5, o);
  // Turf cap spilling over the rim, with tussocks.
  const g = { ...GREEN, disp: (x, y, z) => 0.13 * fbm3(x * 2.5, y * 2.5, z * 2.5, 4), k: 0.12 };
  s.ellipsoid([0.12, top, 0], [v ? 1.65 : 1.25, 0.36, v ? 1.6 : 1.2], g);
  if (v) s.ellipsoid([1.55, 3.5, 0.3], [0.72, 0.24, 0.68], g);
  const r = rand(31 + v);
  for (let i = 0; i < 11; i++) { const a = r() * TAU, d = r() * (v ? 1.2 : 0.8); s.ellipsoid([0.12 + Math.cos(a) * d, top + 0.28, Math.sin(a) * d], [0.24, 0.26 + r() * 0.25, 0.24], g); }
  for (let i = 0; i < 8; i++) { const a = r() * TAU, d = (v ? 1.6 : 1.15); s.cone([0.12 + Math.cos(a) * d, top, Math.sin(a) * d], [0.12 + Math.cos(a) * (d + 0.12), top - 0.6 - r() * 1.1, Math.sin(a) * (d + 0.12)], 0.17, 0.03, g); }
  return [s];
}

/** Natural arch spanning the flight lane: opening about 10 wide, 7 high. */
export function arch() {
  const s = new Sculpt(0.17, 5200, { k: 0.9, slack: 1.0 });
  const o = { ...ROCK, disp: strata(0.75, 0.6, 41) };
  s.tube([[-7.6, -2.5, 0], [-7.3, 3.2, 0.2], [-6.0, 7.9, 0], [-2.2, 10.0, -0.2], [2.2, 10.2, 0], [6.2, 8.3, 0.2], [7.6, 3.4, 0], [8.0, -2.5, 0]], [2.7, 1.95, 1.75, 1.5, 1.45, 1.7, 2.0, 2.8], o);
  s.cone([-9.3, -2, 0.6], [-9.0, 3.6, 0.3], 1.8, 0.8, o);
  s.cone([9.6, -2, -0.5], [9.4, 2.4, -0.4], 1.7, 0.8, o);
  const g = { ...GREEN, disp: (x, y, z) => 0.22 * fbm3(x * 1.4, y * 1.4, z * 1.4, 4), k: 0.25 };
  for (const [x, y] of [[-5.7, 9.4], [-3.4, 11.0], [-1, 11.5], [1.4, 11.55], [3.8, 11.0], [6.2, 9.7]]) s.ellipsoid([x, y, 0], [1.7, 0.42, 1.3], g);
  const r = rand(77);
  for (let i = 0; i < 15; i++) { const x = (r() - 0.5) * 12, y = 11.4 - (x * x) * 0.055, q = r() < 0.5 ? -1 : 1; s.cone([x, y, q * 1.3], [x + 0.1, y - 1.6 - r() * 2.2, q * 1.55], 0.24, 0.05, g); }
  return [s];
}

export function boulder(v) {
  const s = new Sculpt(0.045, 520, { k: 0.15, slack: 0.4 });
  const o = { ...ROCK, disp: crag(0.2, 1.1, 13 + v * 9) };
  s.ellipsoid([0, 0.3, 0], v ? [1.1, 0.55, 0.75] : [0.75, 0.75, 0.8], o);
  s.ellipsoid([v ? -0.8 : 0.7, 0.1, 0.45], [0.42, 0.34, 0.4], o);
  s.ellipsoid([v ? -0.1 : 0, v ? 0.82 : 1.0, 0], [0.55, 0.12, 0.45], { ...GREEN, disp: (x, y, z) => 0.05 * noise3(x * 6, y * 6, z * 6) });
  return [s];
}

export function basalt(v) {
  const s = new Sculpt(0.07, 2600, { k: 0.02, slack: 0.2 });
  const r = rand(91 + v);
  const H = v ? 4.6 : 6.4;
  // Hexagonal prisms on a honeycomb, tallest in the middle, tops snapped off.
  for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) {
    const x = (i + (j & 1) * 0.5) * 0.76, z = j * 0.66, d = Math.hypot(x, z);
    if (d > 1.75) continue;
    const h = Math.max(0.5, (H * (1 - d * 0.33) * (0.72 + 0.4 * r())) / 2), a = 0.1 * r();
    const cut = r() * 9;
    for (let q = 0; q < 3; q++) s.box([x, h - 0.2, z], [0.375, h, 0.2165], 0.015, { ...ROCK, col: 0xd8d0cc, rot: [0, a + (q * Math.PI) / 3, 0], disp: (px, py, pz) => 0.03 * fbm3(px * 2 + cut, py * 1.2, pz * 2, 3) });
  }
  for (let i = 0; i < 6; i++) { const a = r() * TAU, d = 1.7 + r() * 0.5; s.box([Math.cos(a) * d, 0.12, Math.sin(a) * d], [0.34, 0.24, 0.26], 0.03, { ...ROCK, col: 0xc0b8b0, rot: [r(), r() * 3, r()], disp: crag(0.08, 2, i) }); }
  // Embers glowing in the joints near the base.
  for (let i = 0; i < 9; i++) { const a = r() * TAU, d = 1.1 + r() * 0.5; s.ellipsoid([Math.cos(a) * d, 0.1 + r() * 0.5, Math.sin(a) * d], [0.13, 0.2, 0.13], { col: 0xff6a1a, glow: 0.7, rough: 0.6, k: 0.03 }); }
  return [s];
}

// ---------------------------------------------------------------------------
// Ruins
// ---------------------------------------------------------------------------
const MARBLE = { col: 0xd8ccb4, rough: 0.72 };
const wear = (amp, seed) => (x, y, z) => { const n = ridged3(x * 1.4 + seed, y * 1.1, z * 1.4, 4); return amp * (n > 0.62 ? (n - 0.62) * 3.2 : 0) + amp * 0.18 * fbm3(x * 5, y * 5, z * 5, 3); };
export function column(v) {
  const s = new Sculpt(0.045, 2700, { k: 0.03, slack: 0.3 });
  const H = v === 1 ? 4.3 : 7.5;
  const flute = (x, y, z) => 0.032 * Math.pow(0.5 + 0.5 * Math.cos(Math.atan2(z, x) * 16), 1.5) + wear(0.16, 5 + v)(x, y, z);
  const o = { ...MARBLE, disp: wear(0.12, 9 + v) };
  s.box([0, 0.16, 0], [0.92, 0.2, 0.92], 0.03, o);
  s.box([0, 0.43, 0], [0.78, 0.1, 0.78], 0.02, o);
  s.torus([0, 0.6, 0], 0.6, 0.13, o);
  s.cyl([0, 0.6 + (H - 0.6) / 2, 0], (H - 0.6) / 2, 0.62, v === 1 ? 0.57 : 0.51, 0.03, { ...MARBLE, disp: flute });
  if (v === 1) {
    // Snapped shaft with its drums lying beside it.
    s.ellipsoid([0.35, H + 0.1, 0.1], [0.8, 0.55, 0.8], { op: 'sub', ...MARBLE, col: 0xe8dcc4, k: 0.05, disp: crag(0.18, 1.6, 4) });
    s.cyl([1.45, 0.45, 0.7], 0.75, 0.53, 0.53, 0.03, { ...MARBLE, rot: [Math.PI / 2, 0.5, 0], disp: wear(0.14, 2) });
    s.cyl([-1.35, 0.36, -0.5], 0.4, 0.52, 0.52, 0.03, { ...MARBLE, rot: [Math.PI / 2 - 0.2, -0.7, 0], disp: wear(0.14, 6) });
  } else {
    s.torus([0, H - 0.1, 0], 0.52, 0.09, o);
    s.torus([0, H + 0.12, 0], 0.55, 0.15, o);
    for (const q of S) {
      s.cyl([q * 0.66, H + 0.18, 0], 0.62, 0.3, 0.3, 0.03, { ...o, rot: [Math.PI / 2, 0, 0] });
      for (const z of S) s.torus([q * 0.66, H + 0.18, z * 0.62], 0.17, 0.05, { ...o, rot: [Math.PI / 2, 0, 0] });
    }
    s.box([0, H + 0.5, 0], [0.92, 0.14, 0.86], 0.03, o);
  }
  // Creeper climbing the shaft.
  const r = rand(61 + v);
  let a = r() * TAU;
  for (let y = 0.4; y < H * 0.72; y += 0.24) { a += 0.28; s.ellipsoid([Math.cos(a) * 0.62, y, Math.sin(a) * 0.62], [0.17, 0.15, 0.17], { ...GREEN, col: 0xffffff, mark: 1, k: 0.05, disp: (x, yy, z) => 0.06 * noise3(x * 9, yy * 9, z * 9) }); }
  return [s];
}

/** Temple gateway spanning the lane: two piers of columns under a carved lintel. */
export function portal() {
  const s = new Sculpt(0.12, 6200, { k: 0.05, slack: 0.45 });
  const o = { ...MARBLE, disp: wear(0.26, 3) };
  for (const q of S) for (const x of [6.0, 8.3]) {
    s.box([q * x, 0.1, 0], [1.0, 0.45, 1.05], 0.05, o);
    s.cyl([q * x, 4.3, 0], 3.85, 0.74, 0.63, 0.03, { ...MARBLE, disp: (px, y, z) => 0.05 * Math.pow(0.5 + 0.5 * Math.cos(Math.atan2(z, px - q * x) * 14), 1.5) + wear(0.22, x)(px, y, z) });
    s.torus([q * x, 0.65, 0], 0.72, 0.16, o);
    s.torus([q * x, 8.1, 0], 0.66, 0.16, o);
    s.box([q * x, 8.45, 0], [1.0, 0.24, 1.0], 0.04, o);
  }
  s.box([0, 9.15, 0], [9.6, 0.52, 1.0], 0.05, o);
  s.box([0, 10.0, 0], [9.9, 0.38, 1.15], 0.05, o);
  // Broken pediment and a relief eye over the opening.
  s.tri([-9.4, 10.3, 0], [-1.6, 10.3, 0], [-2.0, 12.3, 0], 0.62, o);
  s.tri([9.4, 10.3, 0], [3.4, 10.3, 0], [4.6, 11.5, 0], 0.62, o);
  for (let i = -8; i <= 8; i++) s.box([i * 1.1, 9.15, 1.0], [0.26, 0.36, 0.09], 0.02, { ...MARBLE, col: 0xb8ac94 });
  s.torus([0, 9.2, 1.0], 0.72, 0.15, { ...MARBLE, rot: [Math.PI / 2, 0, 0] });
  s.ellipsoid([0, 9.2, 1.0], [0.42, 0.42, 0.2], { col: 0x5ad8ff, glow: 0.8, rough: 0.2 });
  const r = rand(17);
  for (let i = 0; i < 22; i++) { const x = (r() - 0.5) * 18, l = 0.8 + r() * 2.4; s.cone([x, 10.2, 1.1], [x + 0.1, 10.2 - l, 1.22], 0.22, 0.05, { ...GREEN, k: 0.1, disp: (px, y, z) => 0.1 * noise3(px * 5, y * 5, z * 5) }); }
  return [s];
}

/** Shared face for the stone heads: brow, eyes, long nose, set lips. */
function face(s, y0, k, o, eye) {
  const p = (x, y, z) => [x * k, y0 + y * k, z * k];
  const r = (a, b, c) => [a * k, b * k, c * k];
  s.ellipsoid(p(0, 2.5, -0.1), r(0.95, 1.55, 0.85), { ...o, k: 0.3 * k });
  s.box(p(0, 2.7, -0.15), r(0.86, 1.25, 0.72), 0.3 * k, { ...o, k: 0.3 * k });
  s.box(p(0, 1.35, 0.12), r(0.7, 0.42, 0.62), 0.22 * k, { ...o, k: 0.25 * k });
  s.box(p(0, 3.18, 0.62), r(0.86, 0.17, 0.26), 0.1 * k, { ...o, rot: [0.25, 0, 0], k: 0.14 * k });
  s.tube([p(0, 3.05, 0.66), p(0, 2.5, 0.84), p(0, 2.12, 0.98)], [0.13 * k, 0.17 * k, 0.24 * k], { ...o, k: 0.12 * k });
  for (const q of S) {
    s.ellipsoid(p(q * 0.2, 2.06, 0.86), r(0.13, 0.12, 0.17), { ...o, k: 0.07 * k });
    s.ellipsoid(p(q * 0.42, 2.8, 0.78), r(0.27, 0.17, 0.2), { op: 'sub', ...o, col: 0x4a443c, k: 0.08 * k });
    if (eye) s.ellipsoid(p(q * 0.42, 2.8, 0.62), r(0.2, 0.12, 0.14), eye);
    s.ellipsoid(p(q * 0.5, 2.15, 0.52), r(0.3, 0.42, 0.24), { ...o, k: 0.2 * k });
    // Long ears.
    s.box(p(q * 0.95, 2.55, -0.05), r(0.12, 0.72, 0.24), 0.08 * k, { ...o, k: 0.08 * k });
    s.box(p(q * 1.0, 2.5, 0.0), r(0.06, 0.46, 0.11), 0.03 * k, { op: 'sub', ...o, col: 0x7a7268, k: 0.05 * k });
  }
  s.box(p(0, 1.74, 0.72), r(0.44, 0.075, 0.2), 0.05 * k, { ...o, k: 0.07 * k });
  s.box(p(0, 1.56, 0.7), r(0.4, 0.075, 0.2), 0.05 * k, { ...o, k: 0.07 * k });
  s.box(p(0, 1.65, 0.92), r(0.4, 0.02, 0.1), 0.01 * k, { op: 'sub', ...o, col: 0x3a342c, k: 0.03 * k });
}
const HEADSTONE = { col: 0x8d8576, rough: 0.95 };
export function moai() {
  const s = new Sculpt(0.047, 3400, { k: 0.15, slack: 0.25 });
  const o = { ...HEADSTONE, disp: (x, y, z) => 0.035 * fbm3(x * 3, y * 3, z * 3, 5) + 0.02 * (0.5 - ridged3(x * 2, y * 2, z * 2, 3)) };
  s.ellipsoid([0, 0.1, -0.1], [1.45, 0.75, 1.0], { ...o, k: 0.4 });
  s.box([0, 0.75, -0.1], [0.72, 0.5, 0.6], 0.25, { ...o, k: 0.35 });
  face(s, 0, 1, o, null);
  s.cyl([0, 4.4, -0.12], 0.36, 0.82, 0.72, 0.1, { mark: 1, col: 0xffffff, rough: 0.95, k: 0.02, disp: (x, y, z) => 0.05 * fbm3(x * 4, y * 4, z * 4, 4) });
  s.cyl([0, 4.82, -0.12], 0.1, 0.4, 0.36, 0.05, { mark: 1, col: 0xffffff, rough: 0.95, k: 0.05 });
  for (const [x, y, z] of [[-0.7, 0.55, 0.7], [0.9, 0.5, 0.5], [-0.8, 3.9, -0.3], [0.4, 0.6, 0.85]]) s.ellipsoid([x, y, z], [0.38, 0.22, 0.3], { col: 0x4a5a28, rough: 1, fibre: 1, k: 0.12, disp: (a, b, c) => 0.06 * noise3(a * 8, b * 8, c * 8) });
  return [s];
}

// The Elder Idol, about 8 tall and centred on the origin; the jaw is a bone.
export const IDOL_BONES = [['root', null, [0, 0, 0]], ['jaw', 'root', [0, -2.35, 0.6]]];
export function idol() {
  const s = new Sculpt(0.085, 17000, { k: 0.3, slack: 0.4, bone: 'root' });
  const o = { col: 0x958b7a, rough: 0.92, disp: (x, y, z) => 0.075 * fbm3(x * 1.3, y * 1.3, z * 1.3, 5) + 0.06 * (0.5 - ridged3(x * 0.8, y * 0.8, z * 0.8, 4)) };
  const eye = { mark: 1, glow: 1, col: 0xffffff, rough: 0.1, k: 0.02 };
  const K = 2.35;
  // Skull without the lower face, which belongs to the jaw.
  s.ellipsoid([0, 1.4, -0.4], [2.5, 3.2, 2.2], { ...o, k: 0.7 });
  s.box([0, 1.7, -0.5], [2.25, 2.6, 1.95], 0.8, { ...o, k: 0.7 });
  s.box([0, 2.65, 1.5], [2.35, 0.48, 0.75], 0.28, { ...o, rot: [0.22, 0, 0], k: 0.35 });
  s.tube([[0, 2.4, 1.7], [0, 0.9, 2.2], [0, -0.35, 2.65]], [0.34, 0.45, 0.62], { ...o, k: 0.3 });
  s.box([0, -1.25, 1.35], [1.5, 0.42, 0.95], 0.3, { ...o, k: 0.35 });
  for (const q of S) {
    s.ellipsoid([q * 0.52, -0.5, 2.25], [0.36, 0.32, 0.45], { ...o, k: 0.18 });
    s.ellipsoid([q * 1.1, 1.65, 1.95], [0.78, 0.46, 0.6], { op: 'sub', ...o, col: 0x3a342c, k: 0.2 });
    s.ellipsoid([q * 1.1, 1.65, 1.55], [0.56, 0.32, 0.38], eye);
    s.ellipsoid([q * 1.35, -0.1, 1.2], [0.85, 1.15, 0.75], { ...o, k: 0.5 });
    s.box([q * 2.55, 0.9, -0.2], [0.34, 1.95, 0.66], 0.22, { ...o, k: 0.22 });
    s.box([q * 2.74, 0.8, -0.1], [0.2, 1.25, 0.3], 0.1, { op: 'sub', ...o, col: 0x6a6256, k: 0.12 });
    s.torus([q * 2.7, -1.0, -0.1], 0.36, 0.12, { mark: 0.6, col: 0xe8dcc0, metal: 0.7, rough: 0.35, rot: [0, 0, Math.PI / 2], k: 0.03 });
    // Carved tattoo lines on the cheeks and brow.
    for (let i = 0; i < 4; i++) s.tube([[q * 0.95, 0.75 - i * 0.42, 2.02 - i * 0.06], [q * 1.6, 0.5 - i * 0.42, 1.82 - i * 0.05], [q * 2.05, 0.7 - i * 0.42, 1.3]], [0.055, 0.075, 0.04], { op: 'sub', mark: 1, glow: 0.22, col: 0xffffff, k: 0.05, soft: 0.08 });
    s.tube([[q * 0.3, 3.3, 1.85], [q * 1.0, 3.75, 1.65], [q * 1.75, 3.35, 1.4]], [0.07, 0.09, 0.05], { op: 'sub', mark: 1, glow: 0.3, col: 0xffffff, k: 0.05, soft: 0.08 });
  }
  s.ellipsoid([0, 3.75, 1.6], [0.3, 0.36, 0.3], { ...eye, k: 0.05 });
  s.torus([0, 3.75, 1.68], 0.38, 0.1, { ...o, rot: [Math.PI / 2 - 0.35, 0, 0], k: 0.05 });
  // Crown: a ring of stepped blocks round the red topknot.
  s.cyl([0, 4.75, -0.4], 0.75, 1.75, 1.95, 0.15, { col: 0x8a3a26, rough: 0.95, k: 0.1, disp: o.disp });
  for (let i = 0; i < 11; i++) { const a = (i / 11) * TAU; s.box([Math.cos(a) * 1.95, 5.05 + (i % 2) * 0.28, -0.4 + Math.sin(a) * 1.85], [0.3, 0.55, 0.3], 0.07, { ...o, rot: [0, -a, 0], k: 0.05 }); }
  // Mouth: dark throat with a burning heart, teeth, hinged jaw.
  s.box([0, -1.95, 1.0], [1.25, 0.42, 1.1], 0.2, { op: 'sub', ...o, col: 0x2a1a14, k: 0.15 });
  s.ellipsoid([0, -1.95, 0.55], [0.85, 0.36, 0.5], eye);
  for (let i = -3; i <= 3; i++) s.box([i * 0.34, -1.62, 2.05 - Math.abs(i) * 0.07], [0.15, 0.2, 0.13], 0.04, { ...o, col: 0xb8ac94, k: 0.02 });
  s.box([0, -2.85, 0.45], [1.8, 0.7, 1.5], 0.42, { ...o, bone: 'jaw', k: 0.3 });
  s.box([0, -2.48, 1.68], [1.25, 0.2, 0.42], 0.13, { ...o, bone: 'jaw', k: 0.15 });
  s.ellipsoid([0, -3.05, 1.7], [0.85, 0.52, 0.42], { ...o, bone: 'jaw', k: 0.25 });
  for (let i = -3; i <= 3; i++) s.box([i * 0.33, -2.2, 1.92 - Math.abs(i) * 0.07], [0.14, 0.17, 0.12], 0.04, { ...o, col: 0xb8ac94, bone: 'jaw', k: 0.02 });
  // Torn-away base trailing rubble.
  const r = rand(3);
  for (let i = 0; i < 9; i++) { const a = r() * TAU, d = r() * 1.3; s.cone([Math.cos(a) * d, -2.7, -0.9 + Math.sin(a) * d * 0.7], [Math.cos(a) * d * 0.7, -4.0 - r() * 1.4, -0.9 + Math.sin(a) * d * 0.4], 0.55, 0.08, { ...o, k: 0.2 }); }
  return [s];
}
export function rune() {
  const s = new Sculpt(0.05, 1500, { k: 0.06, slack: 0.2 });
  const o = { col: 0x7d7568, rough: 0.92, disp: (x, y, z) => 0.05 * fbm3(x * 2.2, y * 2.2, z * 2.2, 5) };
  s.box([0, 0, 0], [0.78, 1.15, 0.4], 0.12, o);
  s.cone([0, -1.0, 0], [0.1, -1.75, 0], 0.42, 0.1, { ...o, k: 0.2 });
  const g = { op: 'sub', mark: 1, glow: 1, col: 0xffffff, k: 0.02, soft: 0.05 };
  s.tube([[0, 0.8, 0.42], [0, -0.75, 0.42]], [0.075, 0.075], g);
  s.tube([[-0.42, 0.45, 0.42], [0, 0.1, 0.42], [0.42, 0.45, 0.42]], [0.07, 0.07, 0.07], g);
  s.tube([[-0.36, -0.35, 0.42], [0.36, -0.35, 0.42]], [0.07, 0.07], g);
  return [s];
}
/** Jagged fissures that light up as the idol fails, one mesh per stage. */
export function fissures(stage) {
  const s = new Sculpt(0.05, 700, { mark: 1, glow: 1, col: 0xffffff, rough: 0.2, k: 0.03 });
  const r = rand(stage ? 8 : 4);
  const paths = stage ? [[[0.4, 4.0], [0.9, 3.2], [0.55, 2.5], [1.0, 1.9]], [[-2.0, 3.0], [-1.5, 2.4], [-1.9, 1.6]]] : [[[-1.9, 0.9], [-1.35, 0.2], [-1.7, -0.6], [-1.1, -1.2]], [[1.7, 1.0], [1.95, 0.2], [1.4, -0.4], [1.6, -1.1]]];
  for (const p of paths) s.tube(p.map(([x, y]) => [x, y, 1.98 - Math.abs(x) * 0.28 + r() * 0.05]), p.map((_, i) => 0.13 - i * 0.022));
  return [s];
}

// ---------------------------------------------------------------------------
// Vegetation
// ---------------------------------------------------------------------------
/** Frond of paired leaflets along a drooping rachis, appended to a Sheet. */
function frond(sh, base, ang, len, lift, droop, width, n, o) {
  const ca = Math.cos(ang), sa = Math.sin(ang);
  const at = (t) => { const r = len * t; return [base[0] + ca * r * (1 - 0.18 * t * t), base[1] + lift * r - droop * r * r, base[2] + sa * r * (1 - 0.18 * t * t)]; };
  const dark = { ...o, col: 0x9a9a8a }, tip = { ...o, col: 0xffffff };
  for (let i = 0; i < n; i++) {
    const t = lerp(0.1, 0.98, i / (n - 1)), p = at(t), p1 = at(Math.min(1, t + 1.25 / n));
    const w = width * Math.sin(Math.PI * Math.min(1, 0.16 + t * 0.84)) ** 0.7;
    for (const q of S) {
      // Leaflets sweep forward and hang from the rib.
      const e = [p[0] + (-sa * q * w + ca * w * 0.5), p[1] - w * (0.32 + 0.25 * t), p[2] + (ca * q * w + sa * w * 0.5)];
      const nrm = [-ca * 0.25 + sa * q * 0.3, 1, -sa * 0.25 - ca * q * 0.3];
      const ao = 0.55 + 0.45 * t;
      const a = sh.vert(p, nrm, dark, ao), b = sh.vert(p1, nrm, dark, ao), c = sh.vert(e, nrm, tip, 1);
      if (q > 0) sh.face(a, b, c); else sh.face(b, a, c);
    }
  }
  const R = 6;
  for (let i = 0; i < R; i++) {
    const a = at(i / R), b = at((i + 1) / R), w = 0.035 * (1 - i / R) + 0.008, m = { ...o, mark: 0.5, col: 0xa8a070 };
    const v = [[a, 1], [a, -1], [b, 1], [b, -1]].map(([p, q]) => sh.vert([p[0] - sa * w * q, p[1] + 0.012, p[2] + ca * w * q], [0, 1, 0], m, 0.8));
    sh.face(v[0], v[2], v[1]); sh.face(v[1], v[2], v[3]);
  }
}
const LEAF = { mark: 1, col: 0xffffff, rough: 0.5 };

export function palm(v) {
  const H = v ? 5.6 : 7.4, bend = v ? 0.05 : 0.026;
  const t = new Sculpt(0.042, 1100, { k: 0.05, slack: 0.12 });
  const pts = [], rs = [];
  for (let i = 0; i <= 9; i++) { const y = -0.4 + ((H + 0.4) * i) / 9; pts.push([bend * y * y, y, 0]); rs.push(lerp(0.27, 0.15, i / 9) + (i === 0 ? 0.16 : 0)); }
  t.tube(pts, rs, { col: 0x8f7a5e, rough: 0.95, fibre: 0.4, disp: (x, y, z) => -0.045 * ((y * 2.6) % 1 + 1) % 1 * 1 + 0.015 * noise3(x * 6, y * 3, z * 6) });
  const top = [bend * H * H, H, 0];
  t.ellipsoid([top[0], H - 0.02, 0], [0.27, 0.34, 0.27], { col: 0x6a5a34, rough: 1, fibre: 1 });
  for (let i = 0; i < 5; i++) t.ellipsoid([top[0] + Math.cos(i * 1.3) * 0.28, H - 0.3 - (i % 2) * 0.12, Math.sin(i * 1.3) * 0.28], [0.15, 0.18, 0.15], { col: i % 2 ? 0x6a4a24 : 0x7a8a30, rough: 0.6, k: 0.01 });
  const sh = new Sheet(LEAF);
  const r = rand(40 + v);
  const N = 17;
  for (let i = 0; i < N; i++) {
    const tier = i % 3;
    frond(sh, top, (i / N) * TAU * 2.0 + r() * 0.35, 2.7 + r() * 0.8, [1.0, 0.55, 0.05][tier] + r() * 0.15, [0.3, 0.27, 0.21][tier], 0.62, 17, tier === 2 && r() < 0.5 ? { ...LEAF, mark: 0.45, col: 0xc0a860 } : LEAF);
  }
  return [t, sh];
}

export function fern() {
  const sh = new Sheet(LEAF);
  const r = rand(12);
  for (let i = 0; i < 9; i++) frond(sh, [0, 0, 0], (i / 9) * TAU + r() * 0.4, 1.05 + r() * 0.4, 1.35 + r() * 0.3, 0.95, 0.3, 11, LEAF);
  return [sh];
}

/** Broad-leaved understorey plant. */
export function broadleaf() {
  const sh = new Sheet(LEAF);
  const r = rand(23);
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * TAU + r() * 0.5, L = 1.2 + r() * 0.6, up = 1.0 + r() * 0.8, w = 0.34 + r() * 0.12;
    const ca = Math.cos(a), sa = Math.sin(a), rows = [];
    for (let k = 0; k <= 6; k++) {
      const t = k / 6, d = L * t, y = up * d - 0.62 * d * d, ww = w * Math.sin(Math.PI * Math.min(1, 0.05 + t * 0.95)) ** 0.8;
      const c = [ca * d, y, sa * d], n = [-ca * (up - 1.2 * d), 1.1, -sa * (up - 1.2 * d)];
      const shd = { ...LEAF, col: k % 2 ? 0xffffff : 0xe0e8d0 };
      rows.push([-1, 0, 1].map((q) => sh.vert([c[0] - sa * ww * q, c[1] + Math.abs(q) * ww * 0.35, c[2] + ca * ww * q], [n[0] + sa * q * 0.5, n[1], n[2] - ca * q * 0.5], q ? shd : { ...LEAF, mark: 0.7, col: 0xd8e0a0 }, 0.4 + 0.6 * t)));
    }
    for (let k = 0; k < 6; k++) for (let q = 0; q < 2; q++) { const A = rows[k][q], B = rows[k][q + 1], C = rows[k + 1][q], D = rows[k + 1][q + 1]; sh.face(A, B, C); sh.face(B, D, C); }
  }
  return [sh];
}

export function shroom(v) {
  const s = new Sculpt(0.075, 4200, { k: 0.12, slack: 0.3 });
  const tall = v !== 1;
  const H = tall ? 5.0 : 3.4, R = tall ? 2.5 : 2.0;
  const stem = { col: 0xe6d8bc, rough: 0.8, fibre: 0.5, disp: (x, y, z) => 0.04 * Math.sin(Math.atan2(z, x) * 13 + y * 0.6) + 0.05 * fbm3(x * 2, y * 0.8, z * 2, 3) };
  s.tube([[0, -0.5, 0], [0.1, 0.8, 0], [0.16, H * 0.55, 0.05], [0, H, 0]], [1.0, 0.66, 0.46, 0.5], stem);
  // Ragged skirt.
  s.torus([0.08, H * 0.76, 0.02], 0.62, 0.1, { ...stem, col: 0xf2e8d0, disp: (x, y, z) => 0.08 * Math.sin(Math.atan2(z, x) * 9) });
  // Cap: domed shell with an incurled rim and hollowed, gilled underside.
  s.ellipsoid([0, H + 0.1, 0], [R, R * (tall ? 0.6 : 0.78), R], { mark: 1, col: 0xffffff, rough: 0.35, k: 0.1, disp: (x, y, z) => 0.05 * fbm3(x, y, z, 4) });
  s.ellipsoid([0, H - 0.75, 0], [R * 1.02, R * 0.36, R * 1.02], { op: 'sub', col: 0xd8b890, rough: 0.8, k: 0.12, soft: 0.16, disp: (x, y, z) => 0.075 * Math.cos(Math.atan2(z, x) * 44) });
  s.tube([[0.16, H * 0.5, 0.05], [0, H - 0.5, 0], [0, H + 0.2, 0]], [0.46, 0.48, 0.66], { ...stem, k: 0.2 });
  const r = rand(70 + v);
  for (let i = 0; i < 26; i++) {
    const a = i * 2.4, p = Math.sqrt((i + 0.6) / 27) * 1.28, q = 0.13 + r() * 0.2;
    const y = Math.cos(p) * R * (tall ? 0.6 : 0.78);
    s.ellipsoid([Math.sin(p) * Math.cos(a) * R, H + 0.1 + y, Math.sin(p) * Math.sin(a) * R], [q, q * 0.55, q], { col: 0xfff6e2, rough: 0.7, k: 0.03 });
  }
  // Bioluminescent buttons round the foot.
  for (let i = 0; i < 7; i++) {
    const a = r() * TAU, d = 1.15 + r() * 0.5, h = 0.35 + r() * 0.45;
    s.cone([Math.cos(a) * d, -0.2, Math.sin(a) * d], [Math.cos(a) * d * 1.06, h, Math.sin(a) * d * 1.06], 0.08, 0.06, stem);
    s.ellipsoid([Math.cos(a) * d * 1.06, h, Math.sin(a) * d * 1.06], [0.23, 0.17, 0.23], { col: 0x5ae0c8, glow: 0.4, rough: 0.4, k: 0.02 });
  }
  return [s];
}

/** Wind-twisted dead tree for the canyon and the ash fields. */
export function deadtree() {
  const s = new Sculpt(0.04, 2300, { k: 0.1, slack: 0.15, col: 0x8a7460, rough: 0.95, fibre: 0.9 });
  const tw = (x, y, z) => 0.012 * Math.sin(Math.atan2(z, x) * 5 + y * 2.4) + 0.02 * fbm3(x * 4, y * 1.5, z * 4, 3);
  const r = rand(88);
  s.tube([[0, -0.4, 0], [0.1, 0.9, 0.05], [-0.12, 2.0, 0.1], [0.2, 3.1, -0.05]], [0.42, 0.27, 0.22, 0.15], { disp: tw });
  for (let i = 0; i < 6; i++) { const a = r() * TAU; s.cone([0, 0.1, 0], [Math.cos(a) * 0.9, -0.25, Math.sin(a) * 0.9], 0.2, 0.05, { disp: tw }); }
  const limb = (p, d, l, w, n) => {
    const q = [p[0] + d[0] * l, p[1] + d[1] * l, p[2] + d[2] * l], m = [(p[0] + q[0]) / 2 + (r() - 0.5) * 0.25, (p[1] + q[1]) / 2 + 0.12, (p[2] + q[2]) / 2 + (r() - 0.5) * 0.25];
    s.tube([p, m, q], [w, w * 0.8, Math.max(0.045, w * 0.6)], { disp: w > 0.08 ? tw : undefined });
    if (n > 0) for (let i = 0; i < 2; i++) limb(q, [d[0] * 0.6 + (r() - 0.5) * 1.3, d[1] * 0.5 + 0.35, d[2] * 0.6 + (r() - 0.5) * 1.3], l * 0.68, Math.max(0.055, w * 0.6), n - 1);
  };
  for (const [y, a] of [[1.9, 0.4], [2.4, 2.6], [3.05, 4.4], [3.05, 1.2]]) limb([0.05, y, 0], [Math.cos(a) * 0.8, 0.55, Math.sin(a) * 0.8], 1.05, 0.15, 2);
  return [s];
}

export function crystal() {
  const s = new Sculpt(0.045, 700, { k: 0.02, mark: 1, col: 0xffffff, rough: 0.08, glow: 0.12 });
  const r = rand(55);
  for (let i = 0; i < 9; i++) {
    const a = r() * TAU, t = i ? 0.25 + r() * 0.5 : 0.05, l = i ? 0.8 + r() * 1.4 : 2.7, w = 0.13 + l * 0.085;
    const d = [Math.cos(a) * Math.sin(t), Math.cos(t), Math.sin(a) * Math.sin(t)];
    const b = [Math.cos(a) * 0.35 * (i ? 1 : 0), -0.1, Math.sin(a) * 0.35 * (i ? 1 : 0)], e = b.map((v, k) => v + d[k] * l), m = b.map((v, k) => v + d[k] * l * 0.72);
    s.cone(b, m, w * 0.85, w); s.cone(m, e, w, 0.01);
  }
  s.ellipsoid([0, -0.05, 0], [0.9, 0.3, 0.85], { ...ROCK, mark: 0, glow: 0, disp: crag(0.15, 1.6, 3), k: 0.1 });
  return [s];
}
