// Signed-distance sculpting: models are described as blended primitives (like
// clay), then meshed, relaxed onto the exact surface, decimated and given
// smooth normals, ambient occlusion, painted materials and skin weights.
import { MeshoptSimplifier } from 'meshoptimizer';

// ---------------------------------------------------------------------------
// Noise
// ---------------------------------------------------------------------------
function h3(x, y, z) {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 2147483647 - 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}
/** Value noise in [-1, 1]. */
export function noise3(x, y, z) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  let fx = x - ix, fy = y - iy, fz = z - iz;
  fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy); fz = fz * fz * (3 - 2 * fz);
  const a = h3(ix, iy, iz), b = h3(ix + 1, iy, iz), c = h3(ix, iy + 1, iz), d = h3(ix + 1, iy + 1, iz);
  const e = h3(ix, iy, iz + 1), f = h3(ix + 1, iy, iz + 1), g = h3(ix, iy + 1, iz + 1), h = h3(ix + 1, iy + 1, iz + 1);
  const ab = a + (b - a) * fx, cd = c + (d - c) * fx, ef = e + (f - e) * fx, gh = g + (h - g) * fx;
  const lo = ab + (cd - ab) * fy, hi = ef + (gh - ef) * fy;
  return (lo + (hi - lo) * fz) * 2 - 1;
}
export function fbm3(x, y, z, oct = 4) {
  let v = 0, a = 0.5;
  for (let i = 0; i < oct; i++) { v += a * noise3(x, y, z); x = x * 2.03 + 3.1; y = y * 2.03 + 1.7; z = z * 2.03 + 5.3; a *= 0.5; }
  return v;
}
/** Sharp-crested noise in [0, 1], for eroded rock and folds. */
export function ridged3(x, y, z, oct = 4) {
  let v = 0, a = 0.5;
  for (let i = 0; i < oct; i++) { const n = 1 - Math.abs(noise3(x, y, z)); v += a * n * n; x = x * 2.03 + 3.1; y = y * 2.03 + 1.7; z = z * 2.03 + 5.3; a *= 0.5; }
  return v;
}

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const hex = (c) => [((c >> 16) & 255) / 255, ((c >> 8) & 255) / 255, (c & 255) / 255];

/** Squared distance from p to the segment 0..d. */
function seg2(px, py, pz, d, l2) {
  const t = clamp((px * d[0] + py * d[1] + pz * d[2]) / (l2 || 1e-9), 0, 1);
  const x = px - d[0] * t, y = py - d[1] * t, z = pz - d[2] * t;
  return x * x + y * y + z * z;
}

/** Length of a vector. Math.hypot is an order of magnitude slower in V8. */
const len2 = (x, y) => Math.sqrt(x * x + y * y);
const len3 = (x, y, z) => Math.sqrt(x * x + y * y + z * z);

/** Row-major rotation matrix for XYZ Euler angles, transposed (world -> local). */
function invRot([rx, ry, rz]) {
  const a = Math.cos(rx), b = Math.sin(rx), c = Math.cos(ry), d = Math.sin(ry), e = Math.cos(rz), f = Math.sin(rz);
  const m = [c * e, -c * f, d, a * f + b * e * d, a * e - b * f * d, -b * c, b * f - a * e * d, b * e + a * f * d, a * c];
  return [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]];
}

// ---------------------------------------------------------------------------
// Sculpt: an ordered list of primitives
// ---------------------------------------------------------------------------
/**
 * Material options shared by every primitive:
 *   col    hex albedo (for `mark` areas it multiplies the runtime marking colour)
 *   mark   0..1  use the runtime marking / accent colour
 *   bone2  0..1  use the runtime ivory colour (teeth, horns, claws)
 *   glow   0..1  emissive
 *   rough, metal
 *   scales, hide, fibre  0..1 weights of the micro-detail layers
 *   bone   bone name, or [from, to] to blend along a cone
 *   k      blend radius; `op: 'sub'` carves, `op: 'paint'` only recolours
 *   disp   (x, y, z) => signed displacement
 */
export class Sculpt {
  constructor(cell, tris, defaults = {}) {
    this.cell = cell;
    this.tris = tris;
    this.def = { col: 0xffffff, mark: 0, bone2: 0, glow: 0, rough: 0.7, metal: 0, scales: 0, hide: 0, fibre: 0, k: 0.05, bone: 'root', op: 'add', ...defaults };
    this.prims = [];
    this.index = new Map();
  }

  push(type, o, geo) {
    const m = { ...this.def, ...o };
    const p = { type, ...geo, op: m.op, k: m.k, disp: m.disp ?? null, slack: m.slack ?? (m.disp ? this.cell * 6 : 0),
      mat: [...hex(m.col), m.mark, m.bone2, m.glow, m.rough, m.metal, m.scales, m.hide, m.fibre], bone: m.bone, soft: m.soft ?? null };
    this.prims.push(p);
    return this;
  }

  /** Round cone between two points: limbs, spikes, necks. */
  cone(a, b, ra, rb, o = {}) {
    const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const L = Math.hypot(...d) || 1e-6;
    if (L <= Math.abs(ra - rb)) { rb = clamp(rb, ra - L * 0.98, ra + L * 0.98); }
    return this.push(0, o, { a, d, l2: L * L, ra, rb, c: [a[0] + d[0] / 2, a[1] + d[1] / 2, a[2] + d[2] / 2], R: L / 2 + Math.max(ra, rb) });
  }
  ball(c, r, o = {}) { return this.cone(c, [c[0], c[1] + 1e-5, c[2]], r, r, o); }
  /** Smooth tube through points; radii interpolate, bones may be a list matching the points. */
  tube(pts, radii, o = {}, bones = null) {
    for (let i = 0; i < pts.length - 1; i++) this.cone(pts[i], pts[i + 1], radii[i], radii[i + 1], bones ? { ...o, bone: [bones[i], bones[i + 1]] } : o);
    return this;
  }
  ellipsoid(c, r, o = {}) { return this.push(1, o, { c, r, m: o.rot ? invRot(o.rot) : null, R: Math.max(...r) }); }
  /** Rounded box; `r` = half extents. */
  box(c, r, round = 0.02, o = {}) { return this.push(2, o, { c, r: r.map((v) => Math.max(1e-3, v - round)), round, m: o.rot ? invRot(o.rot) : null, R: Math.hypot(...r) }); }
  /** Torus about the local Y axis. */
  torus(c, R0, r, o = {}) { return this.push(3, o, { c, r0: R0, r1: r, m: o.rot ? invRot(o.rot) : null, R: R0 + r }); }
  /** Thickened triangle: membranes, fins, plates. */
  tri(a, b, c, t, o = {}) {
    const g = [(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3];
    const R = Math.max(...[a, b, c].map((p) => Math.hypot(p[0] - g[0], p[1] - g[1], p[2] - g[2]))) + t;
    const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], ac = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], bc = [c[0] - b[0], c[1] - b[1], c[2] - b[2]];
    const dt = (u, v) => u[0] * v[0] + u[1] * v[1] + u[2] * v[2];
    const d00 = dt(ab, ab), d01 = dt(ab, ac), d11 = dt(ac, ac);
    return this.push(4, o, { a, b, ab, ac, bc, d00, d01, d11, dbc: dt(bc, bc), den: d00 * d11 - d01 * d01 || 1e-9, t, c: g, R });
  }
  /** Capped cylinder about the local Y axis, optionally tapered. */
  cyl(c, h, r0, r1, round = 0.01, o = {}) { return this.push(5, o, { c, h, r0, r1, round, m: o.rot ? invRot(o.rot) : null, R: Math.hypot(h, Math.max(r0, r1)) }); }

  static dist(p, x, y, z) {
    switch (p.type) {
      case 0: {
        const a = p.a, d = p.d;
        const px = x - a[0], py = y - a[1], pz = z - a[2];
        const t = clamp((px * d[0] + py * d[1] + pz * d[2]) / p.l2, 0, 1);
        const qx = px - d[0] * t, qy = py - d[1] * t, qz = pz - d[2] * t;
        return Math.sqrt(qx * qx + qy * qy + qz * qz) - (p.ra + (p.rb - p.ra) * t);
      }
      case 4: {
        // Distance to a triangle, minus its half thickness (allocation-free: this is hot).
        const { a, b, ab, ac, bc } = p;
        const px = x - a[0], py = y - a[1], pz = z - a[2];
        const d20 = px * ab[0] + py * ab[1] + pz * ab[2], d21 = px * ac[0] + py * ac[1] + pz * ac[2];
        const v = (p.d11 * d20 - p.d01 * d21) / p.den, w = (p.d00 * d21 - p.d01 * d20) / p.den;
        if (v >= 0 && w >= 0 && v + w <= 1) {
          const qx = px - ab[0] * v - ac[0] * w, qy = py - ab[1] * v - ac[1] * w, qz = pz - ab[2] * v - ac[2] * w;
          return Math.sqrt(qx * qx + qy * qy + qz * qz) - p.t;
        }
        const m = Math.min(seg2(px, py, pz, ab, p.d00), seg2(px, py, pz, ac, p.d11), seg2(x - b[0], y - b[1], z - b[2], bc, p.dbc));
        return Math.sqrt(m) - p.t;
      }
      default: {
        let px = x - p.c[0], py = y - p.c[1], pz = z - p.c[2];
        const m = p.m;
        if (m) { const tx = m[0] * px + m[1] * py + m[2] * pz, ty = m[3] * px + m[4] * py + m[5] * pz; pz = m[6] * px + m[7] * py + m[8] * pz; px = tx; py = ty; }
        if (p.type === 1) {
          const r = p.r;
          const ax = px / r[0], ay = py / r[1], az = pz / r[2];
          const k0 = Math.sqrt(ax * ax + ay * ay + az * az);
          const k1 = len3(ax / r[0], ay / r[1], az / r[2]);
          return k1 < 1e-9 ? -Math.min(r[0], r[1], r[2]) : (k0 * (k0 - 1)) / k1;
        }
        if (p.type === 2) {
          const qx = Math.abs(px) - p.r[0], qy = Math.abs(py) - p.r[1], qz = Math.abs(pz) - p.r[2];
          return len3(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qy, qz), 0) - p.round;
        }
        if (p.type === 3) return len2(len2(px, pz) - p.r0, py) - p.r1;
        const t = clamp((py + p.h) / (2 * p.h), 0, 1);
        const qx = len2(px, pz) - (p.r0 + (p.r1 - p.r0) * t) + p.round, qy = Math.abs(py) - p.h + p.round;
        return Math.min(Math.max(qx, qy), 0) + len2(Math.max(qx, 0), Math.max(qy, 0)) - p.round;
      }
    }
  }

  /** Blended distance. `list` narrows the primitives considered. */
  eval(x, y, z, list = this.prims) {
    let d = 1e9;
    for (let i = 0; i < list.length; i++) {
      const p = list[i];
      if (p.op === 'paint') continue;
      const c = p.c;
      const lower = len3(x - c[0], y - c[1], z - c[2]) - p.R - p.slack;
      if (p.op === 'add') {
        if (lower > d + p.k && d < 1e8) continue;
        let e = Sculpt.dist(p, x, y, z);
        if (p.disp && Math.abs(e) < p.slack * 2 + p.k) e += p.disp(x, y, z);
        const h = p.k > 0 ? Math.max(p.k - Math.abs(d - e), 0) / p.k : 0;
        d = Math.min(d, e) - h * h * p.k * 0.25;
      } else {
        if (-lower < d - p.k) continue;
        let e = -Sculpt.dist(p, x, y, z);
        if (p.disp) e += p.disp(x, y, z);
        const h = Math.max(p.k - Math.abs(d - e), 0) / (p.k || 1);
        d = Math.max(d, e) + h * h * p.k * 0.25;
      }
    }
    return d;
  }

  /** Primitives that can matter within a small neighbourhood of a point (cached per grid block). */
  near(x, y, z) {
    const g = this.cell * 12;
    const i = Math.floor(x / g), j = Math.floor(y / g), k = Math.floor(z / g);
    const key = (i + 4096) * 67108864 + (j + 4096) * 8192 + (k + 4096);
    let l = this.index.get(key);
    if (!l) {
      const cx = (i + 0.5) * g, cy = (j + 0.5) * g, cz = (k + 0.5) * g;
      // Reach: the block, the blend radius, and the longest occlusion ray.
      const reach = g * 0.87 + this.cell * 21;
      l = this.prims.filter((p) => len3(cx - p.c[0], cy - p.c[1], cz - p.c[2]) - p.R - p.slack < reach + p.k + (p.soft ?? 0));
      this.index.set(key, l);
    }
    return l;
  }

  /** Material and bone weights at a surface point (soft-max over nearby primitives). */
  surface(x, y, z, boneIndex) {
    const prims = this.near(x, y, z);
    const mat = new Float64Array(11);
    const weights = new Map();
    const ds = [];
    let best = 1e9;
    for (const p of prims) {
      if (p.op !== 'add') { ds.push(0); continue; }
      let e = Sculpt.dist(p, x, y, z);
      ds.push(e);
      if (e < best) best = e;
    }
    let sum = 0, bsum = 0;
    const sc = this.cell * 0.7;
    prims.forEach((p, i) => {
      if (p.op !== 'add') return;
      const w = Math.exp(-(ds[i] - best) / sc);
      if (w > 1e-3) { sum += w; for (let j = 0; j < 11; j++) mat[j] += p.mat[j] * w; }
      const bw = Math.exp(-(ds[i] - best) / Math.max(p.k * 0.6, this.cell));
      if (bw < 5e-3) return;
      bsum += bw;
      const add = (b, v) => weights.set(b, (weights.get(b) ?? 0) + v);
      if (Array.isArray(p.bone)) {
        let t = clamp(((x - p.a[0]) * p.d[0] + (y - p.a[1]) * p.d[1] + (z - p.a[2]) * p.d[2]) / p.l2, 0, 1);
        // A cone may cover only part of the span between its two bones.
        if (p.span) t = p.span[0] + t * (p.span[1] - p.span[0]);
        add(boneIndex(p.bone[0]), bw * (1 - t)); add(boneIndex(p.bone[1]), bw * t);
      } else add(boneIndex(p.bone), bw);
    });
    for (let j = 0; j < 11; j++) mat[j] /= sum;
    // Carved and painted regions recolour what is under them.
    prims.forEach((p) => {
      if (p.op === 'add') return;
      const e = Sculpt.dist(p, x, y, z);
      const s = p.soft ?? this.cell * 1.2;
      const w = clamp(0.5 - e / (2 * s), 0, 1) * (p.op === 'sub' ? 1 : 1);
      const ww = p.op === 'sub' ? clamp(1 - Math.abs(e) / s, 0, 1) : w;
      for (let j = 0; j < 11; j++) mat[j] += (p.mat[j] - mat[j]) * ww;
    });
    const top = [...weights.entries()].map(([b, w]) => [b, w / bsum]).sort((a, b) => b[1] - a[1]).slice(0, 4);
    return { mat, bones: top };
  }

  // -------------------------------------------------------------------------
  /** Meshes the sculpt: sparse surface nets, exact projection, decimation, AO. */
  mesh(boneIndex) {
    const h = this.cell;
    const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
    for (const p of this.prims) {
      if (p.op !== 'add') continue;
      const R = p.R + p.slack + h * 3;
      for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a], p.c[a] - R); hi[a] = Math.max(hi[a], p.c[a] + R); }
    }
    const B = 16;
    const n = [0, 1, 2].map((a) => Math.ceil((hi[a] - lo[a]) / h / B) * B + 1);
    const [nx, ny, nz] = n;
    if (nx * ny * nz > 9e7) throw new Error(`grid too large: ${n}`);
    const val = new Float32Array(nx * ny * nz).fill(1);
    const id = (i, j, k) => i + nx * (j + ny * k);
    const active = [];
    // Two levels of blocks: big ones narrow the primitive list cheaply, small
    // ones are sampled only if the surface can pass through them.
    const Q = 4;
    const reach = (size) => (size / 2) * h * Math.sqrt(3);
    const touching = (list, cx, cy, cz, r) => list.filter((p) => len3(cx - p.c[0], cy - p.c[1], cz - p.c[2]) - p.R - p.slack < r + p.k + h * 2);
    const BIG = Q * 4, brB = reach(BIG), br = reach(Q);
    for (let K = 0; K < nz - 1; K += BIG) for (let J = 0; J < ny - 1; J += BIG) for (let I0 = 0; I0 < nx - 1; I0 += BIG) {
      const big = touching(this.prims, lo[0] + (I0 + BIG / 2) * h, lo[1] + (J + BIG / 2) * h, lo[2] + (K + BIG / 2) * h, brB);
      if (!big.some((p) => p.op === 'add')) continue;
      for (let k = K; k < Math.min(K + BIG, nz - 1); k += Q) for (let j = J; j < Math.min(J + BIG, ny - 1); j += Q) for (let i = I0; i < Math.min(I0 + BIG, nx - 1); i += Q) {
        const cx = lo[0] + (i + Q / 2) * h, cy = lo[1] + (j + Q / 2) * h, cz = lo[2] + (k + Q / 2) * h;
        const list = touching(big, cx, cy, cz, br);
        if (!list.some((p) => p.op === 'add')) continue;
        let slack = 0;
        for (const p of list) if (p.slack > slack) slack = p.slack;
        const d = this.eval(cx, cy, cz, list);
        // Ellipsoid distances are approximate, hence the generous margin.
        const margin = br * 1.9 + slack + h;
        if (d > margin) continue;
        const solid = d < -margin;
        for (let c = 0; c <= Q; c++) for (let b = 0; b <= Q; b++) for (let a = 0; a <= Q; a++) {
          const o = id(i + a, j + b, k + c);
          if (solid) val[o] = Math.min(-0.01, val[o] === 1 ? d : val[o]);
          else val[o] = this.eval(lo[0] + (i + a) * h, lo[1] + (j + b) * h, lo[2] + (k + c) * h, list);
        }
        if (!solid) active.push([i, j, k]);
      }
    }
    // Surface nets over the active blocks (and their seams).
    const vert = new Map();
    const pos = [];
    const C = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]];
    const E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
    const g = new Float64Array(8);
    const cellVert = (i, j, k) => {
      const key = id(i, j, k);
      let v = vert.get(key);
      if (v !== undefined) return v;
      let sx = 0, sy = 0, sz = 0, m = 0;
      for (let q = 0; q < 8; q++) g[q] = val[id(i + C[q][0], j + C[q][1], k + C[q][2])];
      for (let q = 0; q < 12; q++) {
        const a = E[q][0], b = E[q][1];
        if (g[a] < 0 === g[b] < 0) continue;
        const t = g[a] / (g[a] - g[b]);
        sx += C[a][0] + (C[b][0] - C[a][0]) * t; sy += C[a][1] + (C[b][1] - C[a][1]) * t; sz += C[a][2] + (C[b][2] - C[a][2]) * t; m++;
      }
      v = pos.length / 3;
      m = m || 1;
      pos.push(lo[0] + (i + sx / m) * h, lo[1] + (j + sy / m) * h, lo[2] + (k + sz / m) * h);
      vert.set(key, v);
      return v;
    };
    const idx = [];
    for (const [bi, bj, bk] of active) {
      for (let k = Math.max(1, bk); k < Math.min(nz - 1, bk + Q); k++) for (let j = Math.max(1, bj); j < Math.min(ny - 1, bj + Q); j++) for (let i = Math.max(1, bi); i < Math.min(nx - 1, bi + Q); i++) {
        const s = val[id(i, j, k)] < 0;
        const quad = (a, b, c, d) => { if (s) idx.push(a, b, c, a, c, d); else idx.push(a, c, b, a, d, c); };
        if (s !== val[id(i + 1, j, k)] < 0) quad(cellVert(i, j - 1, k - 1), cellVert(i, j, k - 1), cellVert(i, j, k), cellVert(i, j - 1, k));
        if (s !== val[id(i, j + 1, k)] < 0) quad(cellVert(i - 1, j, k - 1), cellVert(i - 1, j, k), cellVert(i, j, k), cellVert(i, j, k - 1));
        if (s !== val[id(i, j, k + 1)] < 0) quad(cellVert(i - 1, j - 1, k), cellVert(i, j - 1, k), cellVert(i, j, k), cellVert(i - 1, j, k));
      }
    }
    const P = new Float32Array(pos);
    const nv = P.length / 3;
    const N = new Float32Array(nv * 3);
    const grad = (x, y, z, e) => {
      const q = this.near(x, y, z);
      const gx = this.eval(x + e, y, z, q) - this.eval(x - e, y, z, q), gy = this.eval(x, y + e, z, q) - this.eval(x, y - e, z, q), gz = this.eval(x, y, z + e, q) - this.eval(x, y, z - e, q);
      const l = len3(gx, gy, gz) || 1;
      return [gx / l, gy / l, gz / l, l / (2 * e)];
    };
    for (let v = 0; v < nv; v++) {
      let x = P[v * 3], y = P[v * 3 + 1], z = P[v * 3 + 2];
      const g = grad(x, y, z, h * 0.6);
      const d = clamp(this.eval(x, y, z, this.near(x, y, z)) / Math.max(g[3], 0.5), -h * 0.7, h * 0.7);
      x -= g[0] * d; y -= g[1] * d; z -= g[2] * d;
      P[v * 3] = x; P[v * 3 + 1] = y; P[v * 3 + 2] = z;
      N[v * 3] = g[0]; N[v * 3 + 1] = g[1]; N[v * 3 + 2] = g[2];
    }
    // Decimate, preserving creases through the normals.
    let I = new Uint32Array(idx);
    if (I.length / 3 > this.tris) {
      // Painted borders (colour, marking, ivory, glow, metal) survive as edges too.
      const A = new Float32Array(nv * 9);
      for (let v = 0; v < nv; v++) {
        const m = this.surface(P[v * 3], P[v * 3 + 1], P[v * 3 + 2], boneIndex).mat;
        A.set([N[v * 3], N[v * 3 + 1], N[v * 3 + 2], (m[0] + m[1]) / 2, m[2], m[3], m[4], m[5], m[7]], v * 9);
      }
      const [out] = MeshoptSimplifier.simplifyWithAttributes(I, P, 3, A, 9, [0.35, 0.35, 0.35, 0.5, 0.3, 0.45, 0.45, 0.45, 0.35], null, this.tris * 3, 0.05, []);
      I = out;
    }
    const remap = new Int32Array(nv).fill(-1);
    const out = { pos: [], nor: [], mat: [], ao: [], bi: [], bw: [], idx: [] };
    for (const v of I) {
      if (remap[v] < 0) {
        remap[v] = out.pos.length / 3;
        const x = P[v * 3], y = P[v * 3 + 1], z = P[v * 3 + 2];
        const [gx, gy, gz] = grad(x, y, z, h * 0.8);
        out.pos.push(x, y, z);
        out.nor.push(gx, gy, gz);
        let occ = 0, w = 1, tot = 0;
        for (const s of [2, 5, 10, 20]) { const t = s * h; occ += w * clamp((t - this.eval(x + gx * t, y + gy * t, z + gz * t, this.near(x, y, z))) / t, 0, 1); tot += w; w *= 0.8; }
        out.ao.push(clamp(1 - (occ / tot) * 1.15, 0.12, 1));
        const s = this.surface(x, y, z, boneIndex);
        out.mat.push(...s.mat);
        for (let b = 0; b < 4; b++) { out.bi.push(s.bones[b]?.[0] ?? 0); out.bw.push(s.bones[b]?.[1] ?? 0); }
      }
      out.idx.push(remap[v]);
    }
    return out;
  }
}

/** Hand-built surface (leaves, fronds): plain triangles with the same material fields. */
export class Sheet {
  constructor(defaults = {}) {
    this.def = { col: 0xffffff, mark: 0, bone2: 0, glow: 0, rough: 0.7, metal: 0, scales: 0, hide: 0, fibre: 0, ...defaults };
    this.o = { pos: [], nor: [], mat: [], ao: [], bi: [], bw: [], idx: [] };
  }
  vert(p, n, o = {}, ao = 1) {
    const m = { ...this.def, ...o };
    const l = Math.hypot(...n) || 1;
    this.o.pos.push(...p); this.o.nor.push(n[0] / l, n[1] / l, n[2] / l);
    this.o.mat.push(...hex(m.col), m.mark, m.bone2, m.glow, m.rough, m.metal, m.scales, m.hide, m.fibre);
    this.o.ao.push(ao); this.o.bi.push(0, 0, 0, 0); this.o.bw.push(1, 0, 0, 0);
    return this.o.pos.length / 3 - 1;
  }
  face(a, b, c) { this.o.idx.push(a, b, c); }
  mesh() { return this.o; }
}

/** Joins part meshes into one. */
export function join(parts) {
  const out = { pos: [], nor: [], mat: [], ao: [], bi: [], bw: [], idx: [] };
  for (const p of parts) {
    const base = out.pos.length / 3;
    for (const k of ['pos', 'nor', 'mat', 'ao', 'bi', 'bw']) for (const v of p[k]) out[k].push(v);
    for (const i of p.idx) out.idx.push(i + base);
  }
  return out;
}
