// The island's wildlife. Everything faces +Z (toward the camera when it
// charges). White-painted hide takes the biome hide colour, `mark` the biome
// markings and `bone2` ivory, so one sculpt serves every biome.
import { Sculpt, noise3, fbm3, ridged3 } from './sdf.mjs';

const S = [-1, 1];
const HIDE = { col: 0xffffff, rough: 0.62, scales: 1 };
const DARK = { col: 0x8a8a8a, rough: 0.7, scales: 1 };
const MARK = { mark: 1, col: 0xffffff, rough: 0.55, scales: 0.7 };
const BELLY = { mark: 0.65, col: 0xe8e8e8, rough: 0.6, scales: 0.35, hide: 0.5 };
const IVORY = { bone2: 1, col: 0xffffff, rough: 0.35 };
const IVORY_D = { bone2: 1, col: 0x9a8a78, rough: 0.5 };
const MAW = { bone2: 1, col: 0x8a2018, rough: 0.3 };
const EYE = { mark: 1, glow: 1, col: 0xffffff, rough: 0.1 };
const PUPIL = { bone2: 1, col: 0x120804, rough: 0.05 };
const add3 = (a, b) => a.map((v, i) => v + b[i]);
const mul3 = (a, k) => a.map((v) => v * k);
const lerp = (a, b, t) => a + (b - a) * t;

/** Curved, tapering spike built from a few cones. */
function horn(s, a, dir, curl, len, r, o, n = 5) {
  const pts = [a], rs = [r];
  let p = a, d = dir;
  for (let i = 1; i <= n; i++) {
    const l = Math.hypot(...d);
    d = d.map((v, k) => v / l + curl[k] / n);
    p = add3(p, mul3(d, len / n / Math.hypot(...d)));
    pts.push(p);
    rs.push(r * (1 - i / n) ** 0.8 + 0.004);
  }
  return s.tube(pts, rs, { k: r * 0.4, ...o });
}

// ---------------------------------------------------------------------------
// Heads: one anatomical template (skull, brow, snout, hinged jaw, teeth),
// dressed per species. About 2.6 long; bones: head, jaw.
// ---------------------------------------------------------------------------
export const HEAD_BONES = [
  ['head', null, [0, 0, 0]],
  ['jaw', 'head', [0, -0.26, 0.05]],
];

const HEADS = {
  drake: { snout: 1.55, width: 1, horns: 'swept', frill: 'spines', beard: true },
  wyvern: { snout: 1.75, width: 0.86, horns: 'crest', frill: 'none' },
  serpent: { snout: 1.3, width: 1.12, horns: 'viper', frill: 'hood' },
  sea: { snout: 1.4, width: 1.05, horns: 'none', frill: 'fins', whiskers: true },
  hydra: { snout: 1.25, width: 1, horns: 'none', frill: 'crown' },
};

export function head(kind) {
  const c = HEADS[kind];
  const w = c.width, L = c.snout;
  const h = new Sculpt(0.027, 9000, { bone: 'head', k: 0.14 });
  const rough = (x, y, z) => 0.018 * fbm3(x * 5, y * 5, z * 5, 3);
  const hi = { ...HIDE, disp: rough };
  // Skull, cheeks and neck socket.
  h.ellipsoid([0, 0.04, -0.12], [0.66 * w, 0.52, 0.78], hi);
  h.ellipsoid([0, 0.0, -0.62], [0.6 * w, 0.52, 0.5], hi);
  for (const s of S) h.ellipsoid([s * 0.44 * w, -0.1, 0.02], [0.27, 0.34, 0.46], hi);
  // Snout: bridge, lips and nostril bulbs.
  h.cone([0, 0.1, 0.35], [0, -0.02, L], 0.43 * w, 0.21 * w, hi);
  h.ellipsoid([0, 0.0, L - 0.04], [0.29 * w, 0.17, 0.25], hi);
  h.cone([0, 0.42, 0.1], [0, 0.17, L - 0.1], 0.14, 0.075, { ...MARK, k: 0.12 });
  for (const s of S) {
    h.cone([s * 0.38 * w, -0.13, 0.3], [s * 0.17 * w, -0.13, L + 0.06], 0.12, 0.07, { ...DARK, k: 0.08 });
    h.ellipsoid([s * 0.13 * w, 0.13, L + 0.03], [0.085, 0.07, 0.11], { ...hi, k: 0.06 });
    h.ellipsoid([s * 0.155 * w, 0.14, L + 0.13], [0.03, 0.036, 0.06], { op: 'sub', bone2: 1, col: 0x1a0a08, k: 0.02 });
    // Eye socket under an angry brow; the eye is a slit-pupilled ember.
    h.ellipsoid([s * 0.47 * w, 0.2, 0.42], [0.17, 0.13, 0.22], { op: 'sub', col: 0x3a3a3a, k: 0.06 });
    h.ellipsoid([s * 0.415 * w, 0.195, 0.43], [0.135, 0.125, 0.155], { ...EYE, k: 0.01 });
    h.ellipsoid([s * 0.535 * w, 0.2, 0.465], [0.03, 0.105, 0.028], { ...PUPIL, k: 0.004 });
    h.tube([[s * 0.55 * w, 0.32, 0.0], [s * 0.54 * w, 0.4, 0.34], [s * 0.34 * w, 0.26, 0.78]], [0.1, 0.115, 0.05], { ...DARK, k: 0.07 });
    // Brow and cheek studs.
    for (let i = 0; i < 4; i++) h.cone([s * (0.56 - i * 0.02) * w, 0.4 - i * 0.04, -0.05 + i * 0.17], [s * (0.67 - i * 0.03) * w, 0.52 - i * 0.05, -0.17 + i * 0.16], 0.052, 0.012, { ...IVORY_D, k: 0.03 });
    for (let i = 0; i < 3; i++) h.cone([s * 0.62 * w, -0.12 - i * 0.12, -0.12 - i * 0.08], [s * 0.86 * w, -0.16 - i * 0.16, -0.36 - i * 0.12], 0.062, 0.012, { ...IVORY_D, k: 0.04 });
  }
  // Mouth cavity.
  h.box([0, -0.36, 0.75], [0.3 * w, 0.13, 0.62], 0.08, { op: 'sub', ...MAW, k: 0.05 });
  // Upper teeth.
  const teeth = (bone, y, dir, zs) => {
    for (const s of S) for (let i = 0; i < 8; i++) {
      const t = i / 7;
      const z = lerp(0.42, zs, t), x = s * lerp(0.36, 0.17, t) * w;
      const len = (i === 6 ? 0.3 : i % 2 ? 0.15 : 0.2) * (dir < 0 ? 1 : 0.85);
      h.cone([x, y, z], [x * 0.93, y + dir * len, z + 0.02], 0.043, 0.006, { ...IVORY, bone, k: 0.008 });
    }
  };
  teeth('head', -0.2, -1, L + 0.08);
  // Lower jaw: hinged bone, gum trough, tongue and teeth.
  const jw = { ...HIDE, bone: 'jaw', disp: rough };
  for (const s of S) h.tube([[s * 0.4 * w, -0.28, 0.0], [s * 0.35 * w, -0.5, 0.45], [s * 0.15 * w, -0.47, L - 0.08]], [0.15, 0.135, 0.09], { ...jw, k: 0.08 });
  h.cone([0, -0.52, 0.2], [0, -0.5, L - 0.1], 0.2, 0.12, { ...BELLY, bone: 'jaw', k: 0.12 });
  h.tube([[0, -0.4, 0.3], [0, -0.35, 0.75], [0, -0.33, L - 0.3]], [0.1, 0.09, 0.05], { ...MAW, col: 0xc04038, bone: 'jaw', k: 0.03 });
  teeth('jaw', -0.41, 1, L - 0.06);
  h.ball([0, -0.22, 0.25], 0.17, { ...EYE, k: 0.02 });

  switch (c.horns) {
    case 'swept':
      for (const s of S) {
        horn(h, [s * 0.36, 0.38, -0.35], [s * 0.35, 0.55, -1], [s * -0.1, 0.9, 0.25], 1.75, 0.17, IVORY_D, 7);
        horn(h, [s * 0.54, 0.18, -0.5], [s * 0.8, 0.1, -1], [s * -0.2, 0.7, 0.4], 0.95, 0.11, IVORY_D);
      }
      break;
    case 'crest':
      for (const s of S) horn(h, [s * 0.3, 0.36, -0.4], [s * 0.18, 0.32, -1], [s * -0.1, -0.25, 0], 1.5, 0.13, IVORY_D, 6);
      h.tri([0, 0.42, 0.25], [0, 1.0, -0.95], [0, 0.35, -0.8], 0.035, { ...MARK, k: 0.05 });
      break;
    case 'viper':
      for (const s of S) horn(h, [s * 0.45, 0.42, 0.2], [s * 0.4, 1, -0.3], [0, 0.1, -0.9], 0.72, 0.1, IVORY_D);
      horn(h, [0, 0.16, L - 0.1], [0, 1, 0.25], [0, 0.1, -0.7], 0.5, 0.09, IVORY_D);
      break;
  }
  const fin = (pts, rays, o) => {
    // Webbed fin: rays from a root point with membrane triangles between them.
    for (let i = 0; i < pts.length - 1; i++) h.tri(rays[i], pts[i], [(pts[i][0] + pts[i + 1][0]) / 2 * 0.9 + rays[i][0] * 0.1, (pts[i][1] + pts[i + 1][1]) / 2 * 0.9 + rays[i][1] * 0.1, (pts[i][2] + pts[i + 1][2]) / 2], 0.022, { ...MARK, ...o, k: 0.03 }).tri(rays[i], [(pts[i][0] + pts[i + 1][0]) / 2 * 0.9 + rays[i][0] * 0.1, (pts[i][1] + pts[i + 1][1]) / 2 * 0.9 + rays[i][1] * 0.1, (pts[i][2] + pts[i + 1][2]) / 2], pts[i + 1], 0.022, { ...MARK, ...o, k: 0.03 });
    pts.forEach((p, i) => h.cone(rays[Math.min(i, rays.length - 1)], p, 0.05, 0.014, { ...DARK, k: 0.03 }));
  };
  if (c.frill === 'fins') {
    for (const s of S) {
      const r = [s * 0.5, 0.0, -0.4];
      fin([[s * 1.05, 0.95, -0.95], [s * 1.55, 0.55, -1.05], [s * 1.7, 0.02, -1.0], [s * 1.45, -0.5, -0.85], [s * 0.95, -0.8, -0.65]], [r, r, r, r, r]);
    }
    fin([[0, 0.95, 0.0], [0, 1.25, -0.55], [0, 1.05, -1.15]], [[0, 0.3, 0.1], [0, 0.35, -0.3], [0, 0.35, -0.7]]);
  }
  if (c.frill === 'hood' || c.frill === 'crown') {
    const N = c.frill === 'crown' ? 9 : 7;
    const pts = [], rays = [];
    for (let i = 0; i < N; i++) {
      const a = lerp(-0.35, Math.PI + 0.35, i / (N - 1));
      const R = c.frill === 'crown' ? 1.55 : 1.25;
      pts.push([Math.cos(a) * R, Math.sin(a) * R * 0.95 - 0.05, -0.75 - 0.12 * Math.sin(a)]);
      rays.push([Math.cos(a) * 0.45, Math.sin(a) * 0.35, -0.5]);
    }
    fin(pts, rays);
  }
  if (c.frill === 'spines') for (const s of S) for (let i = 0; i < 5; i++) {
    const a = -0.6 + i * 0.36;
    horn(h, [s * Math.cos(a) * 0.55, Math.sin(a) * 0.45, -0.6], [s * Math.cos(a) * 0.8, Math.sin(a) * 0.8, -1], [0, 0.1, -0.2], 0.62, 0.07, IVORY_D, 3);
  }
  if (c.beard) for (let i = 0; i < 4; i++) horn(h, [0, -0.62, L - 0.35 - i * 0.24], [0, -1, -0.35], [0, 0, -0.8], 0.34 - i * 0.04, 0.055, { ...IVORY_D, bone: 'jaw' }, 3);
  if (c.whiskers) for (const s of S) horn(h, [s * 0.24, -0.08, L - 0.02], [s * 0.9, -0.15, 0.5], [s * 0.3, -0.5, -2.2], 1.7, 0.045, { ...MARK, k: 0.02 }, 8);
  return [h];
}

/** The crawler: a centipede's armoured head with scissoring mandibles and clustered eyes. */
export function crawlerHead() {
  const h = new Sculpt(0.028, 7500, { bone: 'head', k: 0.08 });
  const sh = { col: 0xffffff, rough: 0.28, hide: 0.4, disp: (x, y, z) => 0.02 * fbm3(x * 4, y * 4, z * 4, 3) };
  h.ellipsoid([0, 0.08, 0.1], [0.95, 0.5, 1.0], sh);
  h.ellipsoid([0, 0.2, -0.65], [1.05, 0.5, 0.55], { ...sh, k: 0.04 });
  h.ellipsoid([0, -0.1, 0.75], [0.6, 0.34, 0.5], sh);
  h.cone([0, 0.62, -0.5], [0, 0.35, 0.9], 0.09, 0.05, { ...MARK, scales: 0, rough: 0.3, k: 0.08 });
  h.ellipsoid([0, -0.3, 0.95], [0.3, 0.2, 0.28], { op: 'sub', ...MAW, k: 0.06 });
  h.ball([0, -0.25, 0.85], 0.17, { ...EYE, k: 0.02 });
  for (const s of S) {
    h.ellipsoid([s * 0.55, 0.32, 0.62], [0.2, 0.17, 0.2], { ...EYE, k: 0.01 });
    h.ball([s * 0.75, 0.24, 0.36], 0.12, { ...EYE, k: 0.01 });
    h.ball([s * 0.36, 0.42, 0.78], 0.085, { ...EYE, k: 0.01 });
    h.torus([s * 0.55, 0.32, 0.6], 0.2, 0.045, { ...sh, col: 0x8a8a8a, rot: [1.2, 0, s * -0.5], k: 0.03 });
    // Mandible with an inner saw edge.
    const m = [[s * 0.62, -0.18, 0.7], [s * 0.98, -0.25, 1.25], [s * 0.72, -0.3, 1.78], [s * 0.16, -0.3, 2.0]];
    h.tube(m, [0.2, 0.17, 0.11, 0.015], { ...IVORY_D, rough: 0.25, bone: 'jaw', k: 0.05 });
    for (let i = 0; i < 4; i++) h.cone([s * (0.86 - i * 0.09), -0.27, 1.2 + i * 0.17], [s * (0.6 - i * 0.1), -0.28, 1.26 + i * 0.17], 0.06, 0.008, { ...IVORY, bone: 'jaw', k: 0.02 });
    // Palps, antennae and shell spikes.
    h.tube([[s * 0.28, -0.35, 0.9], [s * 0.4, -0.62, 1.2], [s * 0.2, -0.75, 1.42]], [0.08, 0.06, 0.02], { ...DARK, scales: 0, bone: 'jaw', k: 0.03 });
    horn(h, [s * 0.32, 0.45, 0.65], [s * 0.5, 0.9, 0.9], [s * 0.5, -0.4, -1.8], 2.6, 0.065, { ...MARK, k: 0.02 }, 9);
    for (let i = 0; i < 3; i++) horn(h, [s * (0.85 + i * 0.05), 0.2 - i * 0.1, 0.1 - i * 0.35], [s, 0.35, -0.5], [0, 0.2, -0.3], 0.5, 0.09, IVORY_D, 3);
  }
  return [h];
}

// ---------------------------------------------------------------------------
// Serpentine bodies: one continuous skin over a chain of bones along -Z.
// ---------------------------------------------------------------------------
export const SERPENT_SEGS = 10;
export const SERPENT_SPACING = 1.55;
export const SERPENT_BONES = Array.from({ length: SERPENT_SEGS }, (_, i) => [`s${i}`, null, [0, 0, -i * SERPENT_SPACING]]);

export const BOSS_SEGMENTS = 13;
const BOSS_R = 1.55;
const bossScale = (i) => 1 - (i / BOSS_SEGMENTS) * 0.55;
/** Rest z of the head and each boss segment: must match BeastBoss's rope spacing. */
export const BOSS_Z = (() => {
  const z = [0];
  for (let i = 0; i < BOSS_SEGMENTS; i++) z.push(z[i] - BOSS_R * 1.55 * (i === 0 ? 1.6 : bossScale(i)));
  return z;
})();
const seg = (i) => [`s${i}`, null, [0, 0, BOSS_Z[i]]];
const BODY = Array.from({ length: BOSS_SEGMENTS + 1 }, (_, i) => seg(i));

/**
 * Lofted body. `rad(t)` is the radius along it (0 = neck, 1 = tail tip),
 * `zs` the rest z of each bone. Adds belly plates, back ridge and a stripe.
 */
function body(s, zs, rad, o) {
  const n = zs.length - 1;
  const pts = [], rs = [], bn = [];
  const SUB = 3;
  for (let i = 0; i < n; i++) for (let q = 0; q < SUB; q++) {
    const f = q / SUB;
    pts.push([0, 0, lerp(zs[i], zs[i + 1], f)]); rs.push(rad((i + f) / n)); bn.push([i, f]);
  }
  pts.push([0, 0, zs[n]]); rs.push(rad(1)); bn.push([n, 0]);
  for (let i = 0; i < pts.length - 1; i++) {
    const b = `s${bn[i][0]}`, b1 = `s${Math.min(n, bn[i][0] + 1)}`;
    // Within a span weights run linearly; each sub-cone keeps its share.
    const lo = bn[i][1], hiF = lo + 1 / SUB;
    const cone = (dy, k, mo) => {
      s.cone([0, dy * rs[i], pts[i][2]], [0, dy * rs[i + 1], pts[i + 1][2]], rs[i] * k, rs[i + 1] * k, { ...mo, bone: [b, b1] });
      const p = s.prims[s.prims.length - 1];
      // Re-map the cone's parameter onto the whole bone span.
      p.span = [lo, hiF];
    };
    cone(0, 1, { ...HIDE, disp: o.disp, k: rs[i] * 0.3, ...o.hide });
    cone(-0.3, 0.8, { ...BELLY, disp: o.belly, k: rs[i] * 0.22 });
  }
}
/** Bone weights at arc position z, for parts bolted onto the body. */
const boneAt = (zs, z) => {
  let i = 0;
  while (i < zs.length - 2 && zs[i + 1] > z) i++;
  const f = (zs[i] - z) / (zs[i] - zs[i + 1]);
  return `s${f > 0.5 ? i + 1 : i}`;
};
const bellyPlates = (amp, f) => (x, y, z) => -amp * Math.pow(Math.abs(Math.sin(z * f)), 6);

export function serpentBody(aquatic) {
  const zs = SERPENT_BONES.map((b) => b[2][2]);
  const s = new Sculpt(0.052, 8500, { k: 0.1 });
  const rad = (t) => 0.66 * (1 + 0.28 * Math.sin(Math.min(1, t * 2.2) * Math.PI)) * Math.pow(1 - t, 0.55) + 0.05;
  body(s, zs, rad, { disp: (x, y, z) => 0.02 * fbm3(x * 3, y * 3, z * 3, 3), belly: bellyPlates(0.05, 7) });
  const len = -zs[zs.length - 1];
  for (let i = 0; i < 26; i++) {
    const t = (i + 0.4) / 26.5, z = -t * len, r = rad(t);
    const b = boneAt(zs, z);
    if (aquatic) {
      const hgt = r * (0.75 + 0.35 * Math.sin(i * 1.3));
      s.tri([0, r * 0.85, z + 0.33], [0, r * 0.85, z - 0.33], [0, r + hgt, z - 0.42], 0.035, { ...MARK, bone: b, k: 0.05 });
      s.cone([0, r * 0.9, z + 0.1], [0, r + hgt * 1.12, z - 0.42], 0.05, 0.012, { ...DARK, bone: b, k: 0.03 });
    } else {
      horn(s, [0, r * 0.88, z], [0, 1, -0.7], [0, -0.2, -0.6], r * 0.95, r * 0.17, { ...IVORY_D, bone: b }, 3);
      if (i % 2 === 0) for (const q of S) horn(s, [q * r * 0.72, r * 0.5, z], [q, 0.7, -0.8], [0, 0, -0.4], r * 0.55, r * 0.12, { ...IVORY_D, bone: b }, 3);
    }
    // Side stripe: raised diamond scutes.
    if (i < 22) for (const q of S) s.ellipsoid([q * r * 0.94, r * 0.1, z], [r * 0.14, r * 0.2, 0.2], { ...MARK, bone: b, k: 0.05 });
  }
  if (aquatic) for (const q of S) for (const z of [-2.6, -7.2]) {
    const t = -z / len, r = rad(t), b = boneAt(zs, z);
    s.tri([q * r * 0.8, -0.1, z + 0.45], [q * r * 0.8, -0.1, z - 0.4], [q * (r + 1.25), -0.45, z - 0.95], 0.035, { ...MARK, bone: b, k: 0.06 });
    s.cone([q * r * 0.8, -0.1, z + 0.45], [q * (r + 1.3), -0.47, z - 1.0], 0.09, 0.02, { ...DARK, bone: b, k: 0.05 });
  }
  const e = -len;
  if (aquatic) for (const q of S) s.tri([0, 0, e + 0.8], [0, q * 0.95, e - 0.9], [0, 0, e - 0.25], 0.035, { ...MARK, bone: `s${SERPENT_SEGS - 1}`, k: 0.05 });
  return [s];
}

// ---------------------------------------------------------------------------
// Apex beasts
// ---------------------------------------------------------------------------
const wingBones = (z, x, y) => [
  ['wingL', 's2', [-x, y, z]], ['tipL', 'wingL', [-x - 4.0, y + 0.2, z + 0.95]],
  ['wingR', 's2', [x, y, z]], ['tipR', 'wingR', [x + 4.0, y + 0.2, z + 0.95]],
];
const WING = { z: BOSS_Z[2] + 0.2, x: 1.15, y: 0.75 };
const LEGS = Array.from({ length: 10 }, (_, i) => i + 1);
export const BOSS_BONES = {
  leviathan: BODY,
  serpent: BODY,
  wyvern: [...BODY, ...wingBones(WING.z, WING.x, WING.y)],
  firedrake: [...BODY, ...wingBones(WING.z, WING.x, WING.y)],
  crawler: [...BODY, ...LEGS.flatMap((i) => [[`legL${i}`, `s${i}`, [-1.15 * bossScale(i), -0.35, BOSS_Z[i]]], [`legR${i}`, `s${i}`, [1.15 * bossScale(i), -0.35, BOSS_Z[i]]]])],
};

function wing(s, q) {
  const n = q < 0 ? 'L' : 'R';
  const X = (x, y, z) => [q * (WING.x + x * 1.3), WING.y + y * 1.3, WING.z + z * 1.3];
  const W = `wing${n}`, T = `tip${n}`;
  const shoulder = X(0, 0, 0), wrist = X(3.1, 0.15, 0.75);
  s.tube([X(-0.4, -0.25, 0), X(1.4, 0.2, -0.25), wrist], [0.52, 0.32, 0.24], { ...HIDE, bone: W, k: 0.25, disp: (x, y, z) => 0.03 * fbm3(x * 2, y * 2, z * 2, 3) });
  horn(s, wrist, [q * 0.2, 0.3, 1], [q * 0.4, -0.6, 0], 0.8, 0.16, { ...IVORY_D, bone: T }, 4);
  // Four fingers fanning back from the wrist, membrane slung between them.
  const tips = [X(8.0, 0.2, -0.6), X(7.2, 0.05, -2.8), X(5.6, 0, -4.2), X(3.6, 0, -4.6)];
  const mids = tips.map((p) => [lerp(wrist[0], p[0], 0.5), lerp(wrist[1], p[1], 0.5) + 0.3, lerp(wrist[2], p[2], 0.5)]);
  tips.forEach((p, i) => s.tube([wrist, mids[i], p], [0.17, 0.11, 0.025], { ...HIDE, bone: T, k: 0.08 }));
  const mem = { ...MARK, scales: 0, hide: 0.8, rough: 0.6, k: 0.07 };
  const sag = (a, b, k) => [lerp(a[0], b[0], 0.5) * (1 - k) + wrist[0] * k, lerp(a[1], b[1], 0.5) - 0.12, lerp(a[2], b[2], 0.5) * (1 - k) + wrist[2] * k];
  for (let i = 0; i < 3; i++) {
    const e = sag(tips[i], tips[i + 1], 0.2), m = sag(mids[i], mids[i + 1], 0.0);
    for (const t of [[wrist, mids[i], m], [wrist, m, mids[i + 1]], [mids[i], tips[i], e], [mids[i], e, m], [m, e, mids[i + 1]], [mids[i + 1], e, tips[i + 1]]]) s.tri(...t, 0.085, { ...mem, bone: T });
  }
  const root = X(-0.2, -0.1, -2.6), e = sag(tips[3], root, 0.22), el = X(1.4, 0.15, -0.25);
  for (const t of [[wrist, mids[3], el], [el, mids[3], e], [mids[3], tips[3], e], [el, e, root], [el, root, shoulder]]) s.tri(...t, 0.085, { ...mem, bone: W });
}

export function bossBody(kind) {
  const L = -BOSS_Z[BOSS_SEGMENTS];
  const t2z = (t) => -t * L;
  const R = {
    leviathan: (t) => 1.05 + 0.75 * Math.sin(Math.min(1, t * 1.9) * Math.PI) * (t < 0.53 ? 1 : 0) - 0.85 * t + 0.0,
    serpent: (t) => (1.15 + 0.45 * Math.sin(Math.min(1, t * 1.6) * Math.PI)) * Math.pow(1.001 - t, 0.5) + 0.12,
    crawler: (t) => 1.25 - 0.55 * t,
    wyvern: (t) => 0.85 + 1.1 * Math.exp(-Math.pow((t - 0.2) / 0.11, 2)) - 0.72 * Math.pow(t, 0.7),
    firedrake: (t) => 0.95 + 1.15 * Math.exp(-Math.pow((t - 0.2) / 0.12, 2)) - 0.78 * Math.pow(t, 0.7),
  }[kind];
  const rad = (t) => Math.max(0.1, R(t));
  const winged = kind === 'wyvern' || kind === 'firedrake';
  const s = new Sculpt(winged ? 0.095 : 0.085, winged ? 17000 : 15000, { k: 0.2 });
  if (kind === 'crawler') {
    // Overlapping armour rings, one per segment, over a soft core.
    for (let i = 0; i < BOSS_SEGMENTS; i++) {
      const z = BOSS_Z[i], z1 = BOSS_Z[i + 1], r = rad(i / BOSS_SEGMENTS), b = `s${i}`, m = (z + z1) / 2, half = (z - z1) / 2;
      s.cone([0, 0, z], [0, 0, z1], r * 0.72, r * 0.7, { ...BELLY, bone: [b, `s${i + 1}`], k: 0.15 });
      const disp = (x, y, zz) => 0.05 * fbm3(x * 1.6, y * 1.6, zz * 1.6, 4);
      s.ellipsoid([0, 0.12, m + 0.1], [r * 1.12, r * 0.95, half * 1.18], { col: 0xffffff, rough: 0.3, hide: 0.5, bone: b, disp, k: 0.05 });
      s.ellipsoid([0, r * 0.55, m - half * 0.35], [r * 0.75, r * 0.52, half * 0.75], { ...MARK, scales: 0, hide: 0.4, rough: 0.3, bone: b, disp, k: 0.05 });
      for (const q of S) {
        horn(s, [q * r * 0.98, 0.1, m], [q, 0.3, -0.5], [0, 0.4, -0.3], r * 0.8, r * 0.17, { ...IVORY_D, bone: b }, 3);
        s.ellipsoid([q * r * 0.5, r * 0.86, m - 0.1], [0.13, 0.09, 0.2], { ...EYE, bone: b, k: 0.02 });
        if (i >= 1 && i <= 10) {
          const lb = `leg${q < 0 ? 'L' : 'R'}${i}`, a = [q * r * 0.9, -0.35, z];
          s.tube([a, [q * (r + 0.9), 0.15, z + 0.1], [q * (r + 1.5), -1.2, z + 0.2], [q * (r + 1.35), -2.1, z + 0.45]], [0.25, 0.19, 0.12, 0.02], { ...DARK, scales: 0, rough: 0.3, bone: lb, k: 0.08 });
        }
      }
    }
    for (const q of S) horn(s, [q * 0.35, 0, t2z(1) + 0.3], [q * 0.4, 0.3, -1], [0, 0.6, 0.2], 2.0, 0.2, { ...IVORY_D, bone: `s${BOSS_SEGMENTS}` }, 5);
    return [s];
  }
  body(s, BOSS_Z, rad, { disp: (x, y, z) => 0.05 * fbm3(x * 1.5, y * 1.5, z * 1.5, 4), belly: bellyPlates(0.11, 3.4) });
  const N = 32;
  for (let i = 0; i < N; i++) {
    const t = (i + 0.35) / N, z = t2z(t), r = rad(t), b = boneAt(BOSS_Z, z);
    if (kind === 'leviathan') {
      const hh = r * (0.8 + 0.3 * Math.sin(i * 0.9)) + 0.2;
      s.tri([0, r * 0.85, z + 0.6], [0, r * 0.85, z - 0.6], [0, r + hh, z - 0.8], 0.075, { ...MARK, bone: b, k: 0.09 });
      s.cone([0, r * 0.9, z + 0.15], [0, r + hh * 1.1, z - 0.8], 0.11, 0.02, { ...DARK, bone: b, k: 0.05 });
      if (i % 2) for (const q of S) s.ellipsoid([q * r * 0.93, r * 0.16, z], [0.1, 0.16, 0.26], { ...EYE, glow: 0.5, bone: b, k: 0.05 });
    } else {
      const big = kind === 'firedrake' ? 1.15 : kind === 'serpent' ? 1.0 : 0.8;
      horn(s, [0, r * 0.86, z], [0, 1, -0.65], [0, -0.2, -0.7], (r * 0.7 + 0.3) * big, r * 0.16 + 0.05, { ...IVORY_D, bone: b }, 3);
      if (i % 2 === 0) for (const q of S) {
        horn(s, [q * r * 0.66, r * 0.58, z], [q, 0.8, -0.9], [0, 0, -0.4], (r * 0.4 + 0.2) * big, r * 0.12 + 0.03, { ...IVORY_D, bone: b }, 3);
        s.ellipsoid([q * r * 0.93, 0.05, z], [r * 0.13, r * 0.24, 0.3], { ...MARK, glow: kind === 'firedrake' ? 0.55 : 0, bone: b, k: 0.07 });
      }
    }
  }
  if (kind === 'firedrake') for (const q of S) for (let i = 0; i < 9; i++) {
    // Magma seams along the flanks.
    const t = 0.08 + i * 0.075, z = t2z(t), r = rad(t);
    s.tube([[q * r * 0.8, -r * 0.35, z], [q * r * 0.96, -r * 0.05, z - 0.25], [q * r * 0.9, r * 0.35, z - 0.15]], [0.05, 0.08, 0.03], { ...EYE, glow: 0.8, bone: boneAt(BOSS_Z, z), k: 0.03 });
  }
  if (kind === 'leviathan') for (const q of S) for (const [z, w] of [[-6.5, 3.4], [-14, 2.2]]) {
    const r = rad(-z / L), b = boneAt(BOSS_Z, z);
    const root = [q * r * 0.7, -0.3, z + 0.8];
    const tips = [[q * (r + w), -0.7, z - 0.6], [q * (r + w * 0.85), -0.9, z - 1.7], [q * (r + w * 0.5), -0.8, z - 2.3]];
    tips.forEach((p) => s.cone(root, p, 0.24, 0.03, { ...DARK, bone: b, k: 0.1 }));
    for (let i = 0; i < 2; i++) s.tri(root, tips[i], tips[i + 1], 0.08, { ...MARK, bone: b, k: 0.08 });
  }
  const tail = `s${BOSS_SEGMENTS}`, e = t2z(1);
  if (kind === 'leviathan') for (const q of S) s.tri([0, 0, e + 1.2], [q * 2.4, 0.2, e - 1.6], [0, 0, e - 0.5], 0.07, { ...MARK, bone: tail, k: 0.12 });
  if (winged) {
    for (const q of S) {
      s.tri([0, 0, e + 0.6], [q * 0.9, 0, e - 0.5], [0, 0, e - 1.7], 0.06, { ...MARK, bone: tail, k: 0.06 });
      // Chest and tucked hind legs with talons.
      s.ellipsoid([q * 0.75, -0.35, WING.z + 0.6], [0.75, 0.95, 1.2], { ...HIDE, bone: 's2', k: 0.4 });
      const z = BOSS_Z[4];
      s.tube([[q * 0.75, -0.5, z], [q * 1.3, -1.5, z + 0.3], [q * 1.2, -2.1, z - 0.9], [q * 1.2, -2.6, z - 0.5]], [0.62, 0.4, 0.22, 0.17], { ...HIDE, bone: 's4', k: 0.2 });
      for (const a of [-0.5, 0, 0.5]) horn(s, [q * 1.2, -2.6, z - 0.45], [a, -0.6, 1], [0, -1, -0.3], 0.75, 0.13, { ...IVORY_D, bone: 's4' }, 3);
      wing(s, q);
    }
  }
  if (kind === 'serpent') for (let i = 0; i < 5; i++) s.torus([0, 0, e + 0.35 - i * 0.3], 0.14, 0.13 - i * 0.012, { ...IVORY_D, rot: [Math.PI / 2, 0, 0], bone: tail, k: 0.03 });
  return [s];
}

// ---------------------------------------------------------------------------
// Swarm creatures (instanced, rigid)
// ---------------------------------------------------------------------------
export function razorwing() {
  const s = new Sculpt(0.021, 1700, { k: 0.08 });
  const d = (x, y, z) => 0.012 * fbm3(x * 7, y * 7, z * 7, 2);
  s.tube([[0, 0.02, 0.55], [0, 0.0, 0.1], [0, -0.02, -0.5], [0, 0.03, -1.1], [0, 0.06, -1.7]], [0.21, 0.36, 0.25, 0.1, 0.03], { ...HIDE, disp: d });
  s.ellipsoid([0, -0.14, 0.12], [0.27, 0.25, 0.5], BELLY);
  s.tube([[0, 0.06, 0.6], [0, 0.17, 0.88], [0, 0.18, 1.05]], [0.18, 0.17, 0.16], { ...HIDE, disp: d });
  s.cone([0, 0.17, 1.1], [0, 0.05, 1.78], 0.13, 0.018, { ...IVORY_D, k: 0.04 });
  s.cone([0, 0.03, 1.08], [0, -0.04, 1.55], 0.075, 0.012, { ...IVORY_D, col: 0x7a6a58, k: 0.02 });
  s.tri([0, 0.26, 1.15], [0, 0.72, 0.35], [0, 0.22, 0.75], 0.026, { ...MARK, k: 0.04 });
  s.tri([-0.42, 0.05, -1.95], [0.42, 0.05, -1.95], [0, 0.06, -1.3], 0.024, { ...MARK, k: 0.03 });
  for (const q of S) {
    s.ellipsoid([q * 0.135, 0.22, 1.07], [0.05, 0.05, 0.065], { ...EYE, k: 0.005 });
    s.cone([q * 0.1, 0.3, 0.9], [q * 0.16, 0.27, 1.2], 0.045, 0.02, { ...DARK, k: 0.02 });
    s.ellipsoid([q * 0.26, 0.12, 0.12], [0.18, 0.17, 0.32], HIDE);
    s.tube([[q * 0.17, -0.2, -0.3], [q * 0.2, -0.38, -0.5], [q * 0.19, -0.42, -0.72]], [0.1, 0.05, 0.035], HIDE);
    for (const a of [-0.06, 0.06]) s.cone([q * 0.19 + a * 0.4, -0.42, -0.7], [q * 0.19 + a, -0.5, -0.9], 0.03, 0.006, { ...IVORY, k: 0.01 });
  }
  return [s];
}

/** Right-hand wing pivoting at x = 0; the left is its mirror. */
export function razorwingWing(q) {
  const s = new Sculpt(0.023, 1100, { k: 0.03 });
  const X = (x, y, z) => [q * x, y, z];
  const el = X(0.62, 0.07, 0.12), wr = X(1.05, 0.05, 0.42);
  s.tube([X(-0.05, 0, 0.18), el, wr], [0.12, 0.075, 0.055], HIDE);
  s.cone(wr, X(1.1, 0.06, 0.62), 0.04, 0.008, IVORY_D);
  const tips = [X(2.45, 0.0, -0.05), X(2.0, -0.02, -0.72), X(1.35, -0.03, -1.0), X(0.7, -0.02, -0.95)];
  tips.forEach((t) => s.cone(wr, t, 0.042, 0.012, { ...HIDE, k: 0.02 }));
  const mem = { ...MARK, scales: 0, hide: 0.8, k: 0.025 };
  const pull = (a, b) => [lerp((a[0] + b[0]) / 2, wr[0], 0.2), (a[1] + b[1]) / 2, lerp((a[2] + b[2]) / 2, wr[2], 0.2)];
  for (let i = 0; i < 3; i++) { const m = pull(tips[i], tips[i + 1]); s.tri(wr, tips[i], m, 0.018, mem).tri(wr, m, tips[i + 1], 0.018, mem); }
  const root = X(0, 0, -0.55);
  s.tri(wr, tips[3], el, 0.018, mem).tri(el, tips[3], root, 0.018, mem).tri(el, root, X(0, 0, 0.2), 0.018, mem);
  return [s];
}

export function leaper() {
  const s = new Sculpt(0.02, 2000, { k: 0.07 });
  s.tube([[0, 0.02, 0.95], [0, 0.03, 0.45], [0, 0.0, -0.2], [0, 0.0, -0.8], [0, 0, -1.1]], [0.14, 0.29, 0.27, 0.12, 0.06], { ...HIDE, disp: (x, y, z) => 0.01 * fbm3(x * 7, y * 7, z * 7, 2) });
  s.tube([[0, -0.13, 0.7], [0, -0.16, 0.2], [0, -0.1, -0.6]], [0.14, 0.2, 0.09], BELLY);
  s.box([0, -0.04, 1.02], [0.12, 0.028, 0.16], 0.02, { op: 'sub', ...MAW, k: 0.02 });
  s.cone([0, -0.12, 0.72], [0, -0.13, 1.1], 0.1, 0.06, { ...HIDE, k: 0.04 });
  for (const q of S) {
    s.ellipsoid([q * 0.19, 0.12, 0.72], [0.055, 0.075, 0.075], { ...EYE, k: 0.01 });
    for (let i = 0; i < 4; i++) {
      s.cone([q * 0.09, 0.01, 0.86 + i * 0.06], [q * 0.09, -0.07, 0.88 + i * 0.06], 0.018, 0.004, { ...IVORY, k: 0.004 });
      s.cone([q * 0.08, -0.09, 0.88 + i * 0.055], [q * 0.08, -0.01, 0.9 + i * 0.055], 0.016, 0.004, { ...IVORY, k: 0.004 });
    }
    // Wing-like pectoral fins with rays.
    const r = [q * 0.2, 0.02, 0.35], t = [[q * 1.75, 0.12, -0.05], [q * 1.55, 0.08, -0.45], [q * 1.1, 0.05, -0.65], [q * 0.6, 0.02, -0.6]];
    t.forEach((p) => s.cone(r, p, 0.045, 0.01, { ...DARK, k: 0.02 }));
    for (let i = 0; i < 3; i++) s.tri(r, t[i], t[i + 1], 0.016, { ...MARK, k: 0.02 });
    s.tri([0, 0, -0.95], [0, q * 0.68, -1.75], [0, q * 0.05, -1.38], 0.02, { ...MARK, k: 0.03 });
  }
  for (let i = 0; i < 6; i++) s.cone([0, 0.24, 0.35 - i * 0.16], [0, 0.62 - i * 0.05, 0.1 - i * 0.2], 0.03, 0.006, { ...IVORY_D, k: 0.02 });
  s.tri([0, 0.22, 0.4], [0, 0.55, 0.05], [0, 0.2, -0.6], 0.016, { ...MARK, k: 0.02 });
  return [s];
}

// ---------------------------------------------------------------------------
// Hydra stalk
// ---------------------------------------------------------------------------
export const STALK_BONES = [['base', null, [0, 0, 0]], ...Array.from({ length: 7 }, (_, i) => [`n${i}`, i ? `n${i - 1}` : 'base', [0, 0.2 + i * 0.78, 0]])];
export function stalk() {
  const s = new Sculpt(0.045, 5200, { k: 0.12 });
  const pts = [[0, -1.2, 0]], rs = [0.8], bn = ['base'];
  for (let i = 0; i < 7; i++) { pts.push([0, 0.2 + i * 0.78, 0]); rs.push(0.62 - i * 0.045); bn.push(`n${i}`); }
  pts.push([0, 5.4, 0.05]); rs.push(0.36); bn.push('n6');
  s.tube(pts, rs, { ...HIDE, disp: (x, y, z) => 0.03 * fbm3(x * 3, y * 3, z * 3, 3) }, bn);
  s.tube(pts.map(([x, y, z], i) => [x, y, z + rs[i] * 0.42]), rs.map((r) => r * 0.7), { ...BELLY, disp: (x, y, z) => -0.05 * Math.pow(Math.abs(Math.sin(y * 7)), 6) }, bn);
  for (let i = 0; i < 12; i++) {
    const y = 0.2 + i * 0.42, r = 0.6 - i * 0.024, b = `n${Math.min(6, Math.floor((y - 0.2) / 0.78 + 0.5))}`;
    horn(s, [0, y, -r * 0.85], [0, 0.6, -1], [0, 0.7, 0], 0.55, 0.11, { ...IVORY_D, bone: b }, 3);
    for (const q of S) s.ellipsoid([q * r * 0.92, y + 0.1, 0], [0.09, 0.16, 0.13], { ...MARK, bone: b, k: 0.05 });
  }
  return [s];
}
export function stalkBase() {
  const s = new Sculpt(0.06, 1500, { k: 0.2 });
  const disp = (x, y, z) => 0.22 * (0.6 - ridged3(x * 1.1, y * 1.1, z * 1.1, 3));
  for (let i = 0; i < 9; i++) {
    const a = i * 0.698, R = 1.15 + 0.2 * Math.sin(i * 2.3);
    s.ellipsoid([Math.cos(a) * R, 0.0, Math.sin(a) * R], [0.62, 0.5 + 0.25 * Math.abs(Math.sin(i * 1.7)), 0.55], { col: i % 2 ? 0xffffff : 0xb8b0a8, rough: 0.95, disp });
  }
  return [s];
}

// ---------------------------------------------------------------------------
// One-eyed mammoth
// ---------------------------------------------------------------------------
const LEG = [['FL', -1.15, 1.4], ['FR', 1.15, 1.4], ['BL', -1.15, -1.5], ['BR', 1.15, -1.5]];
export const MAMMOTH_BONES = [
  ['body', null, [0, 0, 0]],
  ...LEG.flatMap(([n, x, z]) => [[`hip${n}`, 'body', [x, 3.3, z]], [`knee${n}`, `hip${n}`, [x, 1.6, z]]]),
  ['head', 'body', [0, 4.9, 2.5]],
  ...Array.from({ length: 6 }, (_, i) => [`t${i}`, i ? `t${i - 1}` : 'head', [0, 4.45 - i * 0.6, 3.6 + (i < 2 ? i * 0.12 : 0.24 - (i - 2) * 0.05)]]),
];
export function mammoth() {
  const s = new Sculpt(0.066, 15000, { k: 0.35, bone: 'body' });
  // Combed coat: long vertical locks.
  const coat = (amp) => (x, y, z) => {
    const a = Math.atan2(x, z);
    return amp * (0.6 * Math.sin(a * 17 + 2.2 * noise3(x * 0.9, y * 0.5, z * 0.9)) * (0.5 + 0.5 * noise3(x, y * 1.2, z)) + 1.0 * noise3(x * 2.4, y * 0.55, z * 2.4));
  };
  const fur = { col: 0xffffff, rough: 0.95, fibre: 1, disp: coat(0.09), slack: 0.3 };
  const under = { ...fur, col: 0xa89c90, disp: coat(0.14) };
  s.ellipsoid([0, 4.2, -0.2], [1.75, 1.55, 2.5], fur);
  s.ellipsoid([0, 5.05, 1.05], [1.45, 1.25, 1.35], fur);
  s.ellipsoid([0, 4.4, -1.7], [1.5, 1.35, 1.2], fur);
  // Skirt of hanging locks.
  for (let i = 0; i < 30; i++) {
    const a = (i / 30) * Math.PI * 2, x = Math.cos(a) * 1.5, z = Math.sin(a) * 2.25 - 0.1;
    const l = 1.0 + 0.45 * Math.sin(i * 2.7);
    s.cone([x, 3.6, z], [x * 1.08, 3.6 - l, z * 1.03], 0.34, 0.05, { ...under, k: 0.18 });
  }
  for (const [n, x, z] of LEG) {
    s.cone([x, 3.5, z], [x, 1.7, z], 0.72, 0.5, { ...fur, bone: `hip${n}` });
    s.cone([x, 1.7, z], [x, 0.35, z], 0.48, 0.52, { ...fur, col: 0xd8ccc0, bone: `knee${n}` });
    for (let i = 0; i < 9; i++) {
      const a = i * 0.7;
      s.cone([x + Math.cos(a) * 0.42, 1.2, z + Math.sin(a) * 0.42], [x + Math.cos(a) * 0.62, 0.3 + 0.12 * Math.sin(i * 3), z + Math.sin(a) * 0.62], 0.2, 0.04, { ...under, bone: `knee${n}`, k: 0.1 });
    }
    s.cyl([x, 0.13, z + 0.04], 0.13, 0.62, 0.56, 0.08, { ...DARK, scales: 0, hide: 1, bone: `knee${n}`, k: 0.06 });
    for (const a of [-0.65, 0, 0.65]) s.ellipsoid([x + Math.sin(a) * 0.52, 0.13, z + 0.04 + Math.cos(a) * 0.52], [0.17, 0.15, 0.12], { ...IVORY_D, bone: `knee${n}`, k: 0.02 });
  }
  s.tube([[0, 4.7, -2.6], [0, 3.9, -3.2], [0, 2.9, -3.3]], [0.2, 0.13, 0.08], fur);
  s.cone([0, 3.0, -3.3], [0, 2.2, -3.3], 0.17, 0.04, under);
  for (let i = 0; i < 6; i++) horn(s, [0, 5.95 - i * 0.24 - i * i * 0.018, 0.75 - i * 0.68], [0, 1, -0.5], [0, 0, -0.6], 0.85 - i * 0.06, 0.2, IVORY_D, 4);
  // Head: high dome, heavy brow, mouth, one great eye.
  const H = { bone: 'head' }, hk = { col: 0xf0e8e0, rough: 0.85, hide: 1, disp: (x, y, z) => 0.05 * fbm3(x * 2.2, y * 2.2, z * 2.2, 4), ...H };
  s.ellipsoid([0, 4.9, 2.55], [1.12, 1.2, 1.05], hk);
  s.ellipsoid([0, 5.85, 2.35], [0.86, 0.72, 0.8], { ...fur, ...H });
  for (let i = 0; i < 7; i++) s.cone([(i - 3) * 0.2, 6.35 - Math.abs(i - 3) * 0.1, 2.6], [(i - 3) * 0.27, 5.95 - Math.abs(i - 3) * 0.12, 3.25], 0.19, 0.05, { ...under, ...H, k: 0.1 });
  s.ellipsoid([0, 4.25, 3.05], [0.68, 0.6, 0.7], hk);
  for (const q of S) {
    s.ellipsoid([q * 0.62, 4.35, 3.0], [0.36, 0.4, 0.48], hk);
    // Ear: a thick, notched flap.
    s.tri([q * 0.85, 5.6, 2.3], [q * 2.05, 5.3, 1.75], [q * 0.95, 4.3, 2.35], 0.09, { ...hk, k: 0.15 });
    s.tri([q * 2.05, 5.3, 1.75], [q * 1.85, 4.1, 1.85], [q * 0.95, 4.3, 2.35], 0.09, { ...hk, k: 0.15 });
    s.ellipsoid([q * 1.5, 4.85, 2.12], [0.4, 0.5, 0.06], { ...MARK, scales: 0, hide: 0.7, rot: [0, q * 0.42, 0], ...H, k: 0.1 });
  }
  s.ellipsoid([0, 5.2, 3.62], [0.52, 0.48, 0.4], { op: 'sub', col: 0x4a4440, bone: 'head', k: 0.12 });
  s.torus([0, 5.2, 3.4], 0.5, 0.13, { ...hk, col: 0xc8bcb0, rot: [Math.PI / 2, 0, 0], k: 0.08 });
  s.ellipsoid([0, 5.2, 3.3], [0.42, 0.42, 0.28], { ...EYE, bone: 'head', k: 0.02 });
  s.ellipsoid([0, 5.2, 3.53], [0.1, 0.27, 0.08], { ...PUPIL, bone: 'head', k: 0.005 });
  const tr = MAMMOTH_BONES.filter((b) => /^t\d/.test(b[0]));
  const pts = tr.map((b) => b[2]);
  pts.push([0, 0.95, 3.75], [0, 0.6, 4.05]);
  s.tube(pts, [0.5, 0.42, 0.36, 0.3, 0.25, 0.22, 0.19, 0.14], { ...hk, bone: undefined, disp: (x, y, z) => -0.035 * Math.pow(Math.abs(Math.sin(y * 9)), 4) }, [...tr.map((b) => b[0]), 't5', 't5']);
  return [s];
}
export function mammothPart(kind) {
  if (kind === 'tuskL' || kind === 'tuskR') {
    const q = kind === 'tuskL' ? -1 : 1;
    const s = new Sculpt(0.04, 900, { ...IVORY, k: 0.06 });
    s.tube([[q * 0.5, -0.5, 0.6], [q * 0.85, -1.15, 1.25], [q * 1.05, -1.65, 2.0], [q * 0.95, -1.6, 2.75], [q * 0.65, -1.15, 3.3], [q * 0.35, -0.6, 3.5]], [0.25, 0.235, 0.21, 0.17, 0.11, 0.03], { disp: (x, y, z) => 0.012 * Math.sin((z + y) * 14) });
    s.torus([q * 0.58, -0.66, 0.78], 0.24, 0.07, { ...MARK, scales: 0, rough: 0.4, metal: 0.6, rot: [0.9, 0, q * 0.5] });
    return [s];
  }
  const s = new Sculpt(0.045, 1100, { ...IVORY_D, k: 0.07, disp: (x, y, z) => 0.05 * fbm3(x * 3, y * 3, z * 3, 4) });
  if (kind === 'brow') {
    s.ellipsoid([0, 0.95, 0.72], [1.0, 0.36, 0.5], { rot: [0.5, 0, 0] });
    for (const q of S) horn(s, [q * 0.7, 1.05, 0.75], [q * 0.8, 0.8, 0.6], [0, 1.2, 0], 0.8, 0.17, IVORY, 4);
    s.cone([0, 1.25, 0.7], [0, 1.75, 1.0], 0.17, 0.03, IVORY);
  } else {
    const q = kind === 'plateL' ? -1 : 1;
    for (let i = 0; i < 3; i++) s.ellipsoid([q * (1.35 + i * 0.13), 5.55 - i * 0.42, 1.2 - i * 0.08], [0.72, 0.22, 0.95 - i * 0.08], { rot: [0, 0, q * -0.75] });
    for (let i = 0; i < 3; i++) horn(s, [q * 1.55, 5.65, 1.85 - i * 0.6], [q * 0.9, 0.9, 0], [0, 0.4, 0], 0.65, 0.15, IVORY, 3);
  }
  return [s];
}
