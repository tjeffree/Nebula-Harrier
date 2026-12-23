// Bakes the tileable micro-relief texture every sculpted surface samples:
//   R = reptile scales, G = creased hide, B = fibre / fur strands, A = stone grain
import sharp from 'sharp';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT = resolve(dirname(fileURLToPath(import.meta.url)), '../public/textures/detail.webp');
const N = 512;
const hash = (x, y, s) => {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
};
const mod = (a, n) => ((a % n) + n) % n;
/** Value noise that repeats every (px, py) lattice cells. */
const noise = (x, y, px, py, s) => {
  const ix = Math.floor(x), iy = Math.floor(y);
  let fx = x - ix, fy = y - iy;
  fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
  const p = (a, b) => hash(mod(ix + a, px), mod(iy + b, py), s);
  const a = p(0, 0) + (p(1, 0) - p(0, 0)) * fx, b = p(0, 1) + (p(1, 1) - p(0, 1)) * fx;
  return a + (b - a) * fy;
};
const fbm = (u, v, f, s, oct = 5) => {
  let r = 0, a = 0.5;
  for (let i = 0; i < oct; i++) { r += a * noise(u * f, v * f, f, f, s + i); f *= 2; a *= 0.5; }
  return r;
};
/** Repeating cellular noise: nearest and second-nearest distances. */
const cells = (u, v, f, s, jitter = 0.9) => {
  const x = u * f, y = v * f, ix = Math.floor(x), iy = Math.floor(y);
  let d1 = 9, d2 = 9;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const cx = mod(ix + i, f), cy = mod(iy + j, f);
    const dx = ix + i + 0.5 + (hash(cx, cy, s) - 0.5) * jitter - x, dy = iy + j + 0.5 + (hash(cx, cy, s + 1) - 0.5) * jitter - y;
    const d = Math.hypot(dx, dy);
    if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d;
  }
  return [d1, d2];
};
const sm = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

const px = Buffer.alloc(N * N * 4);
for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
  const u = x / N, v = y / N;
  const [a1, a2] = cells(u, v, 16, 11, 0.55);
  const scale = sm(0.02, 0.3, a2 - a1) * (0.72 + 0.28 * (1 - a1)) - 0.12 * noise(u * 64, v * 64, 64, 64, 5);
  const w = (fbm(u, v, 6, 31, 3) - 0.45) * 0.12;
  const [b1, b2] = cells(u + w, v + w, 12, 21, 1);
  const [c1, c2] = cells(u, v, 40, 27, 1);
  const hide = 0.62 * sm(0, 0.22, b2 - b1) + 0.26 * sm(0, 0.3, c2 - c1) + 0.12 * noise(u * 128, v * 128, 128, 128, 8);
  const bend = 1.2 * noise(u * 8, v * 4, 8, 4, 41);
  const fibre = 0.6 * noise(u * 96 + bend, v * 10, 96, 10, 43) + 0.4 * noise(u * 192 + bend, v * 16, 192, 16, 44);
  const [g1] = cells(u, v, 28, 61, 1);
  const stone = 0.62 * fbm(u, v, 8, 51, 6) + 0.38 * sm(0.05, 0.4, g1);
  const i = (y * N + x) * 4;
  [scale, hide, fibre, stone].forEach((k, c) => { px[i + c] = Math.round(Math.min(1, Math.max(0, k)) * 255); });
}
mkdirSync(dirname(OUT), { recursive: true });
await sharp(px, { raw: { width: N, height: N, channels: 4 } }).webp({ quality: 88, alphaQuality: 88, exact: true }).toFile(OUT);
console.log(`[detail] wrote ${OUT}`);
