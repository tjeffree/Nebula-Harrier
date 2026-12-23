// Sculpts every model in tools/sculpt and packs them into public/models/models.bin
// (gzip of: u32 header length, JSON header, vertex / index data). Models bake
// in parallel worker threads and are cached one by one, keyed on the sculpting
// source, so an unchanged tree costs nothing.
//   node tools/bake-models.mjs [--only name,name]   (iterate on a few models)
import { Worker, isMainThread, parentPort } from 'node:worker_threads';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { gzipSync } from 'node:zlib';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT_DIR = resolve(HERE, '../public/models');
const CACHE = resolve(HERE, '../node_modules/.cache/nh-models');

if (isMainThread) await main();
else await work();

async function main() {
  const t0 = Date.now();
  const { MODELS } = await import('./sculpt/index.mjs');
  const only = process.argv.includes('--only') ? process.argv[process.argv.indexOf('--only') + 1].split(',') : null;
  // Shared code invalidates everything; a model's own file only its models.
  const src = (f) => readFileSync(resolve(HERE, 'sculpt', f));
  const base = createHash('sha256').update(readFileSync(fileURLToPath(import.meta.url))).update(src('sdf.mjs')).digest('hex');
  const fileHash = Object.fromEntries(
    readdirSync(resolve(HERE, 'sculpt')).map((f) => [f, createHash('sha256').update(base).update(src(f)).digest('hex').slice(0, 16)]),
  );
  mkdirSync(CACHE, { recursive: true });
  const names = Object.keys(MODELS);
  const path = (n) => resolve(CACHE, `${n}-${fileHash[MODELS[n].file]}.json`);
  const todo = names.filter((n) => (!only || only.includes(n)) && !existsSync(path(n)));
  // Heaviest first, so the pool finishes together.
  todo.sort((a, b) => (MODELS[b].weight ?? 1) - (MODELS[a].weight ?? 1));
  const pool = Math.max(1, Math.min(todo.length, availableParallelism() - 2, 6));
  let failed = false;
  const queue = [...todo];
  const runWorker = () =>
    new Promise((done) => {
      const w = new Worker(fileURLToPath(import.meta.url));
      const next = () => {
        const n = queue.shift();
        if (n) w.postMessage(n);
        else w.terminate().then(done);
      };
      w.on('message', (m) => {
        if (m.error) {
          failed = true;
          console.error(`[models] ${m.name}: ${m.error}`);
        } else {
          for (const f of readdirSync(CACHE)) if (f.replace(/-[0-9a-f]{16}\.json$/, '') === m.name) rmSync(resolve(CACHE, f));
          writeFileSync(path(m.name), JSON.stringify({ ...m.head, data: Buffer.from(m.data).toString('base64') }));
          console.log(`[models] ${m.name}: ${m.head.nv} verts, ${m.head.ni / 3} tris, ${m.ms} ms`);
        }
        next();
      });
      w.on('error', (e) => {
        failed = true;
        console.error(e);
        done();
      });
      next();
    });
  if (todo.length) await Promise.all(Array.from({ length: pool }, runWorker));
  if (failed) process.exit(1);

  const header = {};
  const blobs = [];
  let off = 0;
  for (const n of names) {
    if (!existsSync(path(n))) continue;
    const { data, ...head } = JSON.parse(readFileSync(path(n), 'utf8'));
    const b = Buffer.from(data, 'base64');
    header[n] = { ...head, off };
    blobs.push(b);
    off += b.length;
  }
  let json = Buffer.from(JSON.stringify(header));
  json = Buffer.concat([json, Buffer.alloc((4 - (json.length % 4)) % 4, 32)]);
  const len = Buffer.alloc(4);
  len.writeUInt32LE(json.length);
  const packed = gzipSync(Buffer.concat([len, json, ...blobs]), { level: 9 });
  mkdirSync(OUT_DIR, { recursive: true });
  writeFileSync(resolve(OUT_DIR, 'models.bin'), packed);
  const secs = ((Date.now() - t0) / 1000).toFixed(1);
  console.log(`[models] ${Object.keys(header).length} models, ${todo.length} baked, ${(packed.length / 1024).toFixed(0)} KB packed, ${secs} s`);
}

async function work() {
  const { MODELS } = await import('./sculpt/index.mjs');
  const { join } = await import('./sculpt/sdf.mjs');
  const { MeshoptSimplifier } = await import('meshoptimizer');
  await MeshoptSimplifier.ready;
  parentPort.on('message', (name) => {
    try {
      const t = Date.now();
      const def = MODELS[name];
      const bones = def.bones ?? [['root', null, [0, 0, 0]]];
      const index = Object.fromEntries(bones.map(([n], i) => [n, i]));
      const boneIndex = (n) => {
        if (!(n in index)) throw new Error(`unknown bone ${n}`);
        return index[n];
      };
      const m = join(def.build().map((p) => p.mesh(boneIndex)));
      const { head, data } = pack(m, bones);
      parentPort.postMessage({ name, head, data, ms: Date.now() - t });
    } catch (e) {
      parentPort.postMessage({ name, error: e.stack });
    }
  });
}

/**
 * Quantises a mesh to: u16x4 position, i8x4 normal, u8x4 colour + roughness,
 * u8x4 marking / ivory / glow / AO, u8x4 metal + detail layers, then (skinned
 * only) u8x4 bone indices and u8x4 weights, then u16 triangle indices.
 */
function pack(m, bones) {
  const nv = m.pos.length / 3;
  const ni = m.idx.length;
  if (nv > 65535) throw new Error(`too many vertices: ${nv}`);
  const lo = [1e9, 1e9, 1e9];
  const hi = [-1e9, -1e9, -1e9];
  for (let i = 0; i < m.pos.length; i++) {
    lo[i % 3] = Math.min(lo[i % 3], m.pos[i]);
    hi[i % 3] = Math.max(hi[i % 3], m.pos[i]);
  }
  const skinned = bones.length > 1;
  const P = new Uint16Array(nv * 4);
  const N = new Int8Array(nv * 4);
  const U = [0, 0, 0].map(() => new Uint8Array(nv * 4));
  const BI = new Uint8Array(skinned ? nv * 4 : 0);
  const BW = new Uint8Array(skinned ? nv * 4 : 0);
  const u8 = (v) => Math.max(0, Math.min(255, Math.round(v * 255)));
  for (let i = 0; i < nv; i++) {
    for (let a = 0; a < 3; a++) {
      P[i * 4 + a] = Math.round(((m.pos[i * 3 + a] - lo[a]) / (hi[a] - lo[a] || 1)) * 65535);
      N[i * 4 + a] = Math.round(m.nor[i * 3 + a] * 127);
    }
    const q = m.mat.slice(i * 11, i * 11 + 11);
    U[0].set([u8(q[0]), u8(q[1]), u8(q[2]), u8(q[6])], i * 4);
    U[1].set([u8(q[3]), u8(q[4]), u8(q[5]), u8(m.ao[i])], i * 4);
    U[2].set([u8(q[7]), u8(q[8]), u8(q[9]), u8(q[10])], i * 4);
    if (skinned) {
      let left = 255;
      for (let b = 3; b >= 1; b--) {
        const w = u8(m.bw[i * 4 + b]);
        BW[i * 4 + b] = w;
        left -= w;
      }
      BW[i * 4] = Math.max(0, left);
      for (let b = 0; b < 4; b++) BI[i * 4 + b] = m.bi[i * 4 + b];
    }
  }
  let idx = new Uint16Array(m.idx);
  if (idx.byteLength % 4) idx = new Uint16Array([...idx, 0]);
  const bufs = [P, N, ...U, BI, BW, idx].map((a) => Buffer.from(a.buffer, a.byteOffset, a.byteLength));
  return { head: { nv, ni, lo, hi, bones: skinned ? bones : null }, data: Buffer.concat(bufs) };
}
