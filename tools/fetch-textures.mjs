// One-off tool: downloads the CC0 ground / rock scans the terrain uses from
// Poly Haven and packs each into two small WebP files under public/textures.
//   <name>_c.webp  RGB = albedo
//   <name>_n.webp  RG = tangent normal (GL), B = roughness
// The packed files are committed, so builds never touch the network. Re-run
// only to change the selection:  node tools/fetch-textures.mjs
import sharp from 'sharp';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT = resolve(dirname(fileURLToPath(import.meta.url)), '../public/textures');
const SIZE = 512;
const SETS = {
  sand: 'coast_sand_01',
  grass: 'leafy_grass',
  moss: 'forrest_ground_01',
  dry: 'dry_ground_01',
  ash: 'burned_ground_01',
  strata: 'cliff_side',
  crag: 'rock_face_03',
  mossrock: 'mossy_rock',
  basalt: 'lichen_rock',
};
const HEAD = { 'User-Agent': 'asset-fetch/1.0' };

async function get(url) {
  const r = await fetch(url, { headers: HEAD, signal: AbortSignal.timeout(60000) });
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  return r;
}
const pick = (files, re) => {
  const key = Object.keys(files).find((k) => re.test(k));
  return key ? files[key]['1k'].jpg.url : null;
};

mkdirSync(OUT, { recursive: true });
await Promise.all(
  Object.entries(SETS).map(async ([name, id]) => {
    const files = await (await get(`https://api.polyhaven.com/files/${id}`)).json();
    const load = async (url) => sharp(Buffer.from(await (await get(url)).arrayBuffer())).resize(SIZE, SIZE, { kernel: 'lanczos3' });
    const [diff, nor, rough] = await Promise.all([pick(files, /^(diffuse|diff)/i), pick(files, /^nor_gl$/i), pick(files, /^rough$/i)].map(load));
    await diff.removeAlpha().webp({ quality: 82 }).toFile(resolve(OUT, `${name}_c.webp`));
    const n = await nor.removeAlpha().raw().toBuffer();
    const r = await rough.greyscale().raw().toBuffer();
    const step = r.length / (SIZE * SIZE);
    for (let i = 0; i < SIZE * SIZE; i++) n[i * 3 + 2] = r[i * step];
    await sharp(n, { raw: { width: SIZE, height: SIZE, channels: 3 } }).webp({ quality: 84 }).toFile(resolve(OUT, `${name}_n.webp`));
    console.log(`[textures] ${name} <- ${id}`);
  }),
);
