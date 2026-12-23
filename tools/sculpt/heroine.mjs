// The heroine: flight jacket, cargo trousers, boots, goggles, ponytail, scarf
// and a brass twin-tank rocket pack. She faces -Z; the player mostly sees her
// back, so that is where the detail goes. `mark` = the archetype accent.
import { Sculpt, noise3, fbm3 } from './sdf.mjs';

const S = [-1, 1];
const SKIN = 0xc98d68, JACKET = 0x6e3d20, JACKET_D = 0x4e2a16, FLEECE = 0xe6d6b4, PANTS = 0x5b5640, PANTS_D = 0x46422f;
const LEATHER = 0x2e1c12, SOLE = 0x15100d, BRASS = 0xc8923c, STEEL = 0x8d9096, HAIR = 0x5c2210, HAIR_L = 0x8a3a18, SHIRT = 0xd9ccb0;

export const HEROINE_BONES = [
  ['root', null, [0, 0, 0]],
  ['body', 'root', [0, 0, 0]],
  ['chest', 'body', [0, 1.14, 0]],
  ['head', 'chest', [0, 1.72, 0]],
  ['legL', 'body', [-0.1, 0.9, 0]], ['shinL', 'legL', [-0.105, 0.42, -0.01]], ['footL', 'shinL', [-0.105, -0.04, 0]],
  ['legR', 'body', [0.1, 0.9, 0]], ['shinR', 'legR', [0.105, 0.42, -0.01]], ['footR', 'shinR', [0.105, -0.04, 0]],
  ['armL', 'chest', [-0.215, 1.55, 0]], ['foreL', 'armL', [-0.275, 1.26, 0.02]],
  ['armR', 'chest', [0.215, 1.55, 0]], ['foreR', 'armR', [0.3, 1.3, -0.08]],
  ['hair0', 'head', [0, 2.0, 0.1]], ['hair1', 'hair0', [0, 1.99, 0.26]], ['hair2', 'hair1', [0, 1.95, 0.44]], ['hair3', 'hair2', [0, 1.9, 0.62]], ['hair4', 'hair3', [0, 1.85, 0.8]],
  ['scarf0', 'chest', [0.05, 1.69, 0.1]], ['scarf1', 'scarf0', [0.06, 1.69, 0.32]], ['scarf2', 'scarf1', [0.07, 1.68, 0.54]], ['scarf3', 'scarf2', [0.08, 1.66, 0.76]], ['scarf4', 'scarf3', [0.09, 1.64, 0.98]],
];

export function heroine() {
  const parts = [];
  const folds = (amp, f = 9) => (x, y, z) => amp * fbm3(x * f, y * f * 1.7 + x * 4, z * f, 3);

  // --- Clothed body --------------------------------------------------------
  const b = new Sculpt(0.0115, 8200, { k: 0.05, rough: 0.8 });
  const jk = { col: JACKET, rough: 0.55, hide: 0.55, bone: 'chest', disp: folds(0.012, 8) };
  const pt = { col: PANTS, rough: 0.9, fibre: 0.8, disp: folds(0.013, 10) };
  // Trousers.
  b.ellipsoid([0, 0.95, 0.005], [0.165, 0.12, 0.118], { ...pt, bone: 'body' });
  for (const s of S) {
    const n = s < 0 ? 'L' : 'R';
    const x = s * 0.105;
    b.ellipsoid([s * 0.072, 0.89, 0.05], [0.092, 0.1, 0.092], { ...pt, bone: 'body' });
    b.tube([[s * 0.092, 0.88, 0], [s * 0.1, 0.66, -0.012], [x, 0.42, -0.012]], [0.1, 0.088, 0.066], { ...pt, bone: `leg${n}`, k: 0.05 });
    b.ellipsoid([x, 0.42, -0.03], [0.062, 0.075, 0.055], { ...pt, bone: [`leg${n}`, `shin${n}`][1], k: 0.04 });
    b.cone([x, 0.42, -0.01], [x, 0.26, 0.012], 0.066, 0.072, { ...pt, bone: `shin${n}` });
    // Cargo pocket and thigh strap.
    b.box([s * 0.192, 0.66, 0.0], [0.022, 0.075, 0.062], 0.012, { col: PANTS_D, rough: 0.9, fibre: 0.8, bone: `leg${n}`, k: 0.012 });
    b.box([s * 0.205, 0.715, 0.0], [0.016, 0.02, 0.066], 0.008, { col: PANTS, rough: 0.9, fibre: 0.8, bone: `leg${n}`, k: 0.004 });
    b.torus([s * 0.099, 0.57, -0.012], 0.084, 0.011, { col: LEATHER, rough: 0.5, bone: `leg${n}`, k: 0.004 });
    // Knee pad.
    b.ellipsoid([x, 0.42, -0.062], [0.05, 0.066, 0.026], { col: LEATHER, rough: 0.45, bone: `shin${n}`, k: 0.012 });
    // Boot: shaft, calf, cuff, buckles, foot and lugged sole.
    const bt = { col: LEATHER, rough: 0.42, hide: 0.5, bone: `shin${n}` };
    b.tube([[x, 0.27, 0.014], [x, 0.14, 0.016], [x, 0.0, 0.0]], [0.078, 0.07, 0.05], { ...bt, k: 0.03, disp: folds(0.006, 14) });
    b.torus([x, 0.285, 0.014], 0.07, 0.018, { col: JACKET_D, rough: 0.6, bone: `shin${n}`, k: 0.012 });
    for (const y of [0.2, 0.08]) b.torus([x, y, 0.012], y > 0.1 ? 0.074 : 0.06, 0.009, { col: BRASS, metal: 0.9, rough: 0.35, bone: `shin${n}`, k: 0.003 });
    b.tube([[x, -0.05, 0.03], [x, -0.075, -0.05], [x, -0.095, -0.15]], [0.055, 0.05, 0.042], { ...bt, bone: `foot${n}`, k: 0.04 });
    b.box([x, -0.13, -0.055], [0.048, 0.018, 0.128], 0.014, { col: SOLE, rough: 0.95, bone: `foot${n}`, k: 0.008 });
    b.box([x, -0.14, 0.045], [0.044, 0.03, 0.035], 0.01, { col: SOLE, rough: 0.95, bone: `foot${n}`, k: 0.006 });
  }
  // Belt and pouches.
  b.torus([0, 1.035, 0.0], 0.138, 0.021, { col: LEATHER, rough: 0.45, bone: 'body', k: 0.008 });
  b.box([0, 1.035, -0.15], [0.034, 0.026, 0.012], 0.006, { col: BRASS, metal: 1, rough: 0.3, bone: 'body', k: 0.003 });
  for (const s of S) b.box([s * 0.158, 0.995, 0.03], [0.03, 0.05, 0.046], 0.014, { col: LEATHER, rough: 0.5, bone: 'body', k: 0.008 });
  b.box([0.1, 0.995, 0.13], [0.04, 0.042, 0.024], 0.012, { col: JACKET_D, rough: 0.55, bone: 'body', k: 0.008 });
  // Jacket torso.
  b.ellipsoid([0, 1.14, 0], [0.132, 0.13, 0.1], { ...jk, bone: ['body', 'chest'][1] });
  b.ellipsoid([0, 1.35, 0.0], [0.172, 0.2, 0.122], jk);
  b.ellipsoid([0, 1.5, 0.0], [0.19, 0.115, 0.11], jk);
  for (const s of S) {
    b.ellipsoid([s * 0.075, 1.4, -0.082], [0.075, 0.08, 0.068], jk);
    b.cone([s * 0.05, 1.66, 0.01], [s * 0.19, 1.575, 0.0], 0.05, 0.05, { ...jk, k: 0.04 });
    // Ribbed hem and shoulder flash in the accent colour.
    b.ellipsoid([s * 0.225, 1.565, 0.0], [0.074, 0.066, 0.078], { ...jk, bone: s < 0 ? 'armL' : 'armR' });
  }
  b.torus([0, 1.075, 0], 0.13, 0.024, { col: JACKET_D, rough: 0.85, fibre: 0.9, bone: 'body', k: 0.012 });
  b.box([0, 1.36, -0.125], [0.05, 0.2, 0.02], 0.015, { col: SHIRT, rough: 0.85, fibre: 0.6, bone: 'chest', k: 0.012 });
  // Fleece collar.
  b.torus([0, 1.68, 0.012], 0.092, 0.042, { col: FLEECE, rough: 1, fibre: 1, bone: 'chest', k: 0.02, disp: (x, y, z) => 0.012 * noise3(x * 45, y * 45, z * 45) });
  // Left arm: hangs ready, gloved, whip emitter in hand.
  const arm = (n, pts, elbow) => {
    const j = { ...jk, disp: folds(0.01, 14) };
    b.tube([pts[0], pts[1]], [0.066, 0.052], { ...j, bone: `arm${n}`, k: 0.035 });
    b.tube([pts[1], elbow], [0.053, 0.043], { ...j, bone: `fore${n}`, k: 0.03 });
    b.tube([elbow, pts[2]], [0.05, 0.036], { col: LEATHER, rough: 0.45, hide: 0.5, bone: `fore${n}`, k: 0.012 });
    const f = [(pts[0][0] + pts[1][0]) / 2, (pts[0][1] + pts[1][1]) / 2, (pts[0][2] + pts[1][2]) / 2];
    b.push(1, { op: 'paint', mark: 1, col: 0xffffff, rough: 0.7, bone: `arm${n}`, soft: 0.004 }, { c: f, r: [0.12, 0.022, 0.12], m: null, R: 0.13 });
  };
  arm('L', [[-0.222, 1.55, 0], [-0.275, 1.26, 0.02], [-0.285, 1.0, -0.06]], [-0.28, 1.14, -0.018]);
  arm('R', [[0.222, 1.55, 0], [0.3, 1.3, -0.08], [0.24, 1.33, -0.38]], [0.27, 1.315, -0.23]);
  parts.push(b);

  // --- Hands -----------------------------------------------------------------
  const hd = new Sculpt(0.0075, 1500, { col: LEATHER, rough: 0.45, hide: 0.5, k: 0.014 });
  hd.ellipsoid([-0.286, 0.965, -0.075], [0.03, 0.046, 0.036], { bone: 'foreL' });
  hd.ellipsoid([0.237, 1.335, -0.425], [0.032, 0.036, 0.046], { bone: 'foreR' });
  for (let i = 0; i < 4; i++) {
    hd.tube([[-0.31 + i * 0.004, 0.955 - i * 0.017, -0.09], [-0.296, 0.945 - i * 0.017, -0.125], [-0.268, 0.95 - i * 0.017, -0.11]], [0.0125, 0.012, 0.01], { bone: 'foreL', k: 0.006 });
    hd.tube([[0.262, 1.352 - i * 0.02, -0.45], [0.245, 1.352 - i * 0.02, -0.488], [0.215, 1.352 - i * 0.02, -0.475]], [0.0125, 0.012, 0.01], { bone: 'foreR', k: 0.006 });
  }
  parts.push(hd);

  // --- Head and hair ---------------------------------------------------------
  const h = new Sculpt(0.0078, 5200, { bone: 'head', k: 0.03, rough: 0.55 });
  const sk = { col: SKIN, rough: 0.5 };
  h.cone([0, 1.66, 0.0], [0, 1.82, -0.005], 0.05, 0.047, { ...sk, bone: ['chest', 'head'][1] });
  h.ellipsoid([0, 1.925, 0.0], [0.082, 0.105, 0.095], sk);
  h.ellipsoid([0, 1.87, -0.045], [0.056, 0.055, 0.052], sk);
  h.cone([0, 1.915, -0.1], [0, 1.895, -0.112], 0.01, 0.014, { ...sk, k: 0.015 });
  for (const s of S) {
    h.ellipsoid([s * 0.084, 1.915, 0.008], [0.013, 0.028, 0.019], { ...sk, k: 0.01 });
    h.ellipsoid([s * 0.033, 1.922, -0.084], [0.015, 0.009, 0.01], { col: 0xf2ece2, rough: 0.2, k: 0.003 });
    h.ball([s * 0.033, 1.922, -0.09], 0.0065, { col: 0x2a1a10, rough: 0.2, k: 0.001 });
  }
  h.push(1, { op: 'paint', col: 0xa04a3a, bone: 'head', soft: 0.004 }, { c: [0, 1.868, -0.097], r: [0.022, 0.007, 0.02], m: null, R: 0.03 });
  // Swept-back hair with combed strands running to the tie.
  const strand = (x, y, z) => {
    const a = Math.atan2(y - 1.97, x);
    return 0.0022 * Math.sin(a * 24 + 2.4 * noise3(x * 14, y * 14, z * 9)) + 0.005 * noise3(x * 16, y * 16, z * 6);
  };
  const hr = { col: HAIR, rough: 0.42, fibre: 0.5, disp: strand, k: 0.02 };
  h.ellipsoid([0, 1.955, 0.022], [0.094, 0.1, 0.1], hr);
  h.ellipsoid([0, 1.9, 0.062], [0.08, 0.08, 0.062], hr);
  h.ellipsoid([0.02, 2.02, -0.055], [0.068, 0.036, 0.05], { ...hr, col: HAIR_L });
  for (const s of S) h.tube([[s * 0.062, 2.0, -0.075], [s * 0.088, 1.93, -0.06], [s * 0.09, 1.85, -0.045]], [0.02, 0.014, 0.004], { ...hr, col: HAIR_L });
  h.ball([0, 1.985, 0.118], 0.045, hr);
  h.torus([0, 1.985, 0.142], 0.03, 0.014, { mark: 1, rough: 0.7, fibre: 0.6, rot: [Math.PI / 2, 0, 0], k: 0.004 });
  const pony = [[0, 1.99, 0.13], [0, 2.0, 0.26], [0, 1.96, 0.44], [0, 1.9, 0.62], [0, 1.85, 0.8], [0, 1.8, 0.95]];
  const pb = ['hair0', 'hair1', 'hair2', 'hair3', 'hair4', 'hair4'];
  const comb = (x, y, z) => 0.0035 * Math.sin(Math.atan2(y - 1.92, x) * 7 + z * 9 + 2 * noise3(x * 12, y * 12, z * 6)) + 0.006 * noise3(x * 18, y * 18, z * 4);
  h.tube(pony, [0.022, 0.044, 0.05, 0.041, 0.025, 0.004], { col: HAIR, rough: 0.42, fibre: 0.5, disp: comb, k: 0.03 }, pb);
  for (const [dx, dy] of [[0.028, 0.012], [-0.03, -0.01], [0.008, -0.036]]) {
    h.tube(pony.map((p, i) => [p[0] + dx * Math.min(1, i / 2), p[1] + dy * Math.min(1, i / 2), p[2] - 0.05]), [0.01, 0.02, 0.024, 0.019, 0.011, 0.002], { col: HAIR_L, rough: 0.4, fibre: 0.5, disp: comb, k: 0.02 }, pb);
  }
  // Goggles pushed up on the brow.
  h.torus([0, 1.985, 0.008], 0.096, 0.0105, { col: LEATHER, rough: 0.5, rot: [-0.22, 0, 0], k: 0.004 });
  for (const s of S) {
    h.cyl([s * 0.041, 2.012, -0.092], 0.02, 0.034, 0.036, 0.006, { col: BRASS, metal: 1, rough: 0.28, rot: [Math.PI / 2 - 0.5, 0, 0], k: 0.004 });
    h.cyl([s * 0.041, 2.022, -0.111], 0.004, 0.026, 0.026, 0.003, { col: 0x2a5a66, rough: 0.05, metal: 0.3, rot: [Math.PI / 2 - 0.5, 0, 0], k: 0.001 });
  }
  parts.push(h);

  // --- Scarf -----------------------------------------------------------------
  const sc = new Sculpt(0.0105, 1700, { mark: 1, rough: 0.85, fibre: 1, k: 0.012 });
  const weave = (x, y, z) => 0.007 * noise3(x * 16, y * 16, z * 7);
  sc.torus([0, 1.725, 0.0], 0.076, 0.034, { bone: 'chest', rot: [0.12, 0, 0], disp: weave });
  sc.torus([0, 1.7, -0.006], 0.088, 0.026, { bone: 'chest', rot: [-0.16, 0, 0.1], disp: weave });
  for (const [ox, len, w] of [[0.062, 5, 0.034], [-0.052, 4, 0.03]]) {
    for (let i = 0; i < len - 1; i++) {
      const p = (j) => [ox + j * 0.022 * Math.sign(ox), 1.69 - j * 0.012 + 0.014 * Math.sin(j * 1.9 + ox * 40), 0.1 + j * 0.22 * (ox > 0 ? 1 : 0.86)];
      const a = p(i), c = p(i + 1);
      const wa = w * (1 + 0.1 * i), wc = w * (1 + 0.1 * (i + 1));
      for (let q = 0; q < 4; q++) {
        // Split each span so weights change gradually between the scarf bones.
        const t0 = q / 4, t1 = (q + 1) / 4;
        const m = (t) => [a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t, a[2] + (c[2] - a[2]) * t, wa + (wc - wa) * t];
        const u = m(t0), v = m(t1);
        const o = { bone: `scarf${t0 < 0.5 ? i : i + 1}`, disp: weave, k: 0.02 };
        sc.tri([u[0] - u[3], u[1], u[2]], [u[0] + u[3], u[1] + 0.012, u[2]], [v[0] + v[3], v[1] + 0.012, v[2]], 0.011, o);
        sc.tri([u[0] - u[3], u[1], u[2]], [v[0] + v[3], v[1] + 0.012, v[2]], [v[0] - v[3], v[1], v[2]], 0.011, o);
      }
    }
  }
  parts.push(sc);

  // --- Rocket pack -----------------------------------------------------------
  const p = new Sculpt(0.0088, 7600, { bone: 'chest', k: 0.008 });
  const br = { col: BRASS, metal: 1, rough: 0.27 }, st = { col: STEEL, metal: 1, rough: 0.35 }, le = { col: LEATHER, rough: 0.5, hide: 0.4 };
  p.box([0, 1.37, 0.155], [0.12, 0.2, 0.034], 0.02, le);
  p.box([0, 1.42, 0.2], [0.04, 0.13, 0.03], 0.012, st);
  p.cyl([0, 1.45, 0.24], 0.016, 0.045, 0.045, 0.006, { ...br, rot: [Math.PI / 2, 0, 0] });
  p.cyl([0, 1.45, 0.256], 0.004, 0.03, 0.03, 0.002, { glow: 1, mark: 1, rot: [Math.PI / 2, 0, 0], k: 0.001 });
  p.box([0, 1.33, 0.235], [0.028, 0.045, 0.012], 0.006, { mark: 1, rough: 0.4 });
  for (const s of S) {
    const x = s * 0.125;
    p.tube([[x, 1.21, 0.25], [x, 1.52, 0.225]], [0.083, 0.083], br);
    for (const y of [1.25, 1.36, 1.47]) p.torus([x, y, 0.249 - (y - 1.21) * 0.08], 0.083, 0.0095, { ...(y === 1.36 ? { mark: 1, rough: 0.45 } : le), rot: [-0.08, 0, 0] });
    p.cone([x, 1.6, 0.219], [x, 1.665, 0.214], 0.026, 0.018, st);
    p.torus([x, 1.63, 0.216], 0.026, 0.007, br);
    // Nozzle bell with a hot throat.
    p.cyl([x, 1.1, 0.262], 0.05, 0.082, 0.05, 0.008, { ...st, col: 0x5a5450, rot: [-0.08, 0, 0], k: 0.012 });
    p.torus([x, 1.055, 0.266], 0.078, 0.012, { ...st, rot: [-0.08, 0, 0] });
    p.cyl([x, 1.045, 0.267], 0.045, 0.068, 0.04, 0.004, { op: 'sub', glow: 0.55, mark: 1, col: 0xffffff, rot: [-0.08, 0, 0], k: 0.002, soft: 0.02 });
    // Swept stabiliser fin.
    p.tri([s * 0.2, 1.34, 0.25], [s * 0.2, 1.17, 0.27], [s * 0.315, 1.12, 0.31], 0.009, { mark: 1, rough: 0.4 });
    p.tri([s * 0.2, 1.34, 0.25], [s * 0.315, 1.12, 0.31], [s * 0.3, 1.2, 0.3], 0.009, { mark: 1, rough: 0.4 });
    // Fuel lines.
    p.tube([[s * 0.03, 1.55, 0.21], [s * 0.05, 1.63, 0.225], [s * 0.095, 1.655, 0.217]], [0.011, 0.011, 0.011], br);
    p.tube([[s * 0.03, 1.3, 0.225], [s * 0.06, 1.17, 0.215], [s * 0.1, 1.14, 0.235]], [0.012, 0.012, 0.012], le);
    // Shoulder straps.
    p.tube([[s * 0.095, 1.5, 0.15], [s * 0.115, 1.625, 0.05], [s * 0.115, 1.585, -0.09], [s * 0.1, 1.42, -0.15], [s * 0.12, 1.22, -0.1], [s * 0.125, 1.2, 0.1]], [0.018, 0.018, 0.018, 0.018, 0.016, 0.016], le);
  }
  parts.push(p);

  // --- Blaster (right hand) and whip emitter (left) ---------------------------
  const g = new Sculpt(0.0072, 2600, { bone: 'foreR', k: 0.005 });
  const gx = 0.237;
  g.cone([gx, 1.34, -0.44], [gx, 1.29, -0.415], 0.019, 0.022, le);
  g.box([gx, 1.385, -0.49], [0.026, 0.036, 0.11], 0.012, { col: 0x3a3634, metal: 0.8, rough: 0.4 });
  g.cyl([gx, 1.395, -0.68], 0.1, 0.02, 0.024, 0.004, { ...br, rot: [Math.PI / 2, 0, 0] });
  for (const z of [-0.62, -0.665, -0.71]) g.torus([gx, 1.395, z], 0.026, 0.0065, { ...st, rot: [Math.PI / 2, 0, 0] });
  g.torus([gx, 1.395, -0.778], 0.023, 0.008, { mark: 1, glow: 0.8, rot: [Math.PI / 2, 0, 0] });
  g.tube([[gx, 1.428, -0.42], [gx, 1.43, -0.56]], [0.011, 0.011], { mark: 1, glow: 0.8 });
  g.cone([gx, 1.41, -0.39], [gx, 1.41, -0.37], 0.024, 0.016, br);
  g.cone([-0.284, 0.94, -0.03], [-0.284, 0.918, -0.2], 0.015, 0.017, { ...br, bone: 'foreL' });
  g.torus([-0.284, 0.923, -0.165], 0.02, 0.006, { ...st, bone: 'foreL', rot: [Math.PI / 2, 0, 0] });
  g.ball([-0.284, 0.915, -0.222], 0.021, { mark: 1, glow: 1, bone: 'foreL' });
  parts.push(g);
  return parts;
}
