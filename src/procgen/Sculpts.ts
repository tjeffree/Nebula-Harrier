import * as THREE from 'three';
import * as fflate from 'three/examples/jsm/libs/fflate.module.js';
import type { SurfaceUniforms } from './Shaders';

/**
 * Runtime side of the sculpting pipeline (tools/bake-models.mjs): unpacks the
 * baked meshes, builds skeletons, and shades them with one physically based
 * material that understands their painted channels.
 */
interface ModelHead {
  nv: number;
  ni: number;
  lo: [number, number, number];
  hi: [number, number, number];
  bones: [string, string | null, [number, number, number]][] | null;
  off: number;
}

// Present at runtime, but missing from three's typings.
const { gunzipSync } = fflate as unknown as { gunzipSync(data: Uint8Array): Uint8Array };

let heads: Record<string, ModelHead> = {};
let blob = new ArrayBuffer(0);
let blobStart = 0;
let detailTex: THREE.Texture | null = null;
const geometries = new Map<string, THREE.BufferGeometry>();

/** Loads the packed models and shared detail texture. Must finish before any model is built. */
export async function loadSculpts(onProgress: (f: number) => void = () => {}): Promise<void> {
  const base = import.meta.env.BASE_URL;
  const res = await fetch(`${base}models/models.bin`);
  if (!res.ok) throw new Error(`models.bin: HTTP ${res.status}`);
  let bytes: Uint8Array = new Uint8Array(await res.arrayBuffer());
  onProgress(0.6);
  // Some hosts label the file as gzip-encoded, in which case it arrives unpacked.
  if (bytes[0] === 0x1f && bytes[1] === 0x8b) bytes = gunzipSync(bytes);
  const view = new DataView(bytes.buffer, bytes.byteOffset);
  const len = view.getUint32(0, true);
  heads = JSON.parse(new TextDecoder().decode(bytes.subarray(4, 4 + len))) as Record<string, ModelHead>;
  blob = bytes.buffer as ArrayBuffer;
  blobStart = bytes.byteOffset + 4 + len;
  detailTex = await new THREE.TextureLoader().loadAsync(`${base}textures/detail.webp`);
  detailTex.wrapS = detailTex.wrapT = THREE.RepeatWrapping;
  detailTex.colorSpace = THREE.NoColorSpace;
  detailTex.anisotropy = 4;
  onProgress(1);
}

export const sculptNames = (): string[] => Object.keys(heads);

/** Shared geometry for a baked model (positions already dequantised). */
export function sculptGeometry(name: string): THREE.BufferGeometry {
  const cached = geometries.get(name);
  if (cached) return cached;
  const h = heads[name];
  if (!h) throw new Error(`unknown model "${name}"`);
  let o = blobStart + h.off;
  // The gzip payload keeps 4-byte alignment, but the header offset may not.
  const take = (bytes: number) => {
    const b = blob.slice(o, o + bytes);
    o += bytes;
    return b;
  };
  const g = new THREE.BufferGeometry();
  const q = new Uint16Array(take(h.nv * 8));
  const pos = new Float32Array(h.nv * 3);
  for (let i = 0; i < h.nv; i++) for (let a = 0; a < 3; a++) pos[i * 3 + a] = h.lo[a] + (q[i * 4 + a] / 65535) * (h.hi[a] - h.lo[a]);
  const nq = new Int8Array(take(h.nv * 4));
  const nor = new Int8Array(h.nv * 3);
  for (let i = 0; i < h.nv; i++) for (let a = 0; a < 3; a++) nor[i * 3 + a] = nq[i * 4 + a];
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3, true));
  for (const k of ['aCol', 'aMat', 'aDet']) g.setAttribute(k, new THREE.BufferAttribute(new Uint8Array(take(h.nv * 4)), 4, true));
  if (h.bones) {
    g.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint8Array(take(h.nv * 4)), 4));
    g.setAttribute('skinWeight', new THREE.BufferAttribute(new Uint8Array(take(h.nv * 4)), 4, true));
  }
  g.setIndex(new THREE.BufferAttribute(new Uint16Array(take(h.ni * 2)), 1));
  g.computeBoundingSphere();
  geometries.set(name, g);
  return g;
}

export interface SculptUniforms extends SurfaceUniforms {
  /** Multiplies the painted albedo (white = as painted). */
  uBase: { value: THREE.Color };
  /** Biome marking / archetype accent colour. */
  uMark: { value: THREE.Color };
  /** Teeth, horns and claws. */
  uIvory: { value: THREE.Color };
  /** Strength of the painted glow. */
  uGlow: { value: number };
}
export type SculptMaterial = THREE.MeshStandardMaterial & { uniforms: SculptUniforms };

export interface SculptMaterialOptions {
  base?: THREE.ColorRepresentation;
  mark?: THREE.ColorRepresentation;
  ivory?: THREE.ColorRepresentation;
  glow?: number;
  rim?: THREE.ColorRepresentation;
  rimStrength?: number;
  /** Micro-detail repeats per world unit, and relief depth. */
  detailScale?: number;
  detailDepth?: number;
  /** 0..1: stone grain on areas with no other detail layer. */
  stone?: number;
  doubleSided?: boolean;
  /** Instanced swarm: the instance colour carries the marking, driven to white by the hit flash. */
  instanced?: boolean;
  /** Instanced scenery: the instance colour tints the `mark` areas, without a hit flash. */
  scenery?: boolean;
  /** Triplanar rock scan laid over the stone detail layer. */
  rock?: { c: { value: THREE.Texture | null }; n: { value: THREE.Texture | null }; scale: number };
  /** Vertex sway for foliage. */
  sway?: { time: { value: number }; amount: number };
}

export function createSculptMaterial(o: SculptMaterialOptions = {}): SculptMaterial {
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 1, side: o.doubleSided ? THREE.DoubleSide : THREE.FrontSide }) as SculptMaterial;
  const uniforms: SculptUniforms = {
    uFlash: { value: 0 },
    uEdge: { value: new THREE.Color(o.rim ?? 0xffd2a8) },
    uRim: { value: o.rimStrength ?? 0.35 },
    uBase: { value: new THREE.Color(o.base ?? 0xffffff) },
    uMark: { value: new THREE.Color(o.mark ?? 0xffffff) },
    uIvory: { value: new THREE.Color(o.ivory ?? 0xe2d4b6) },
    uGlow: { value: o.glow ?? 5 },
  };
  mat.uniforms = uniforms;
  const inst = o.instanced || o.scenery;
  const extra: Record<string, THREE.IUniform> = {
    uDetail: { value: detailTex },
    uDetailScale: { value: o.detailScale ?? 1.4 },
    uDetailDepth: { value: o.detailDepth ?? 0.02 },
    uStone: { value: o.stone ?? 0 },
  };
  if (o.rock) Object.assign(extra, { uRockC: o.rock.c, uRockN: o.rock.n, uRockScale: { value: o.rock.scale } });
  if (o.sway) Object.assign(extra, { uTime: o.sway.time, uSway: { value: o.sway.amount } });
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms, extra);
    sh.vertexShader = sh.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute vec4 aCol, aMat, aDet;
        varying vec4 vCol, vMat, vDet;
        varying vec3 vRest, vRestN;
        ${o.sway ? 'uniform float uTime, uSway;' : ''}
        ${o.rock ? 'varying vec3 vWorldN;' : ''}`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vCol = aCol; vMat = aMat; vDet = aDet; vRest = position; vRestN = normal;
        ${o.rock ? 'vWorldN = normal;' : ''}
        ${
          o.sway
            ? `{
          vec3 sway0 = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
          float sk = position.y * position.y * uSway;
          transformed.x += sin(uTime * 1.7 + sway0.x * 0.6 + position.z) * sk;
          transformed.z += cos(uTime * 1.3 + sway0.x * 0.4 + position.x) * sk * 0.7;
        }`
            : ''
        }`,
      );
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec4 vCol, vMat, vDet;
        varying vec3 vRest, vRestN;
        uniform float uFlash, uRim, uGlow, uDetailScale, uDetailDepth;
        uniform vec3 uEdge, uBase, uMark, uIvory;
        uniform sampler2D uDetail;
        ${o.rock ? 'uniform sampler2D uRockC, uRockN; uniform float uRockScale; varying vec3 vWorldN;\n        float rockLum(vec3 p, vec3 w) { return dot(texture2D(uRockC, p.zy).rgb * w.x + texture2D(uRockC, p.xz).rgb * w.y + texture2D(uRockC, p.xy).rgb * w.z, vec3(0.3, 0.59, 0.11)); }' : ''}
        uniform float uStone;
        float gFlash;
        vec3 gSlope;
        vec3 triW(vec3 n) { vec3 w = pow(abs(n), vec3(4.0)); return w / (w.x + w.y + w.z); }
        vec4 gLayers;
        float reliefAt(vec3 p, vec3 w) {
          return dot(texture2D(uDetail, p.zy) * w.x + texture2D(uDetail, p.xz) * w.y + texture2D(uDetail, p.xy) * w.z, gLayers);
        }
        // Bump from the height at this pixel and its two neighbours (smooth, unlike derivatives of the height itself).
        vec3 bumpN(vec3 pos, vec3 n, vec2 slope, float face) {
          vec3 sx = dFdx(pos), sy = dFdy(pos);
          vec3 r1 = cross(sy, n), r2 = cross(n, sx);
          float det = dot(sx, r1) * face;
          vec3 g = sign(det) * (slope.x * r1 + slope.y * r2);
          return normalize(abs(det) * n - g);
        }`,
      )
      .replace(
        '#include <color_fragment>',
        `vec3 mk = uMark;
        gFlash = uFlash;
        ${o.instanced ? 'mk = vColor; gFlash = smoothstep(0.55, 0.95, min(vColor.r, min(vColor.g, vColor.b)));' : ''}
        ${o.scenery ? 'mk = vColor;' : ''}
        vec3 painted = pow(vCol.rgb, vec3(2.2));
        vec3 sculptBase = painted * uBase;
        sculptBase = mix(sculptBase, painted * mk, vMat.x);
        sculptBase = mix(sculptBase, painted * uIvory, vMat.y);
        // Micro-detail: fades out with distance so it never shimmers.
        vec3 tw = triW(vRestN);
        vec3 dp = vRest * uDetailScale;
        float stoneK = clamp(1.0 - vDet.y - vDet.z - vDet.w, 0.0, 1.0) * uStone;
        gLayers = vec4(vDet.yzw, stoneK);
        float relief = reliefAt(dp, tw);
        float detailFade = smoothstep(75.0, 18.0, length(vViewPosition));
        gSlope = vec3(reliefAt(dp + dFdx(dp), tw) - relief, reliefAt(dp + dFdy(dp), tw) - relief, 0.0) * detailFade * uDetailDepth;
        float cavity = mix(1.0, 0.55 + 0.6 * relief / max(vDet.y + vDet.z + vDet.w + stoneK, 0.01), detailFade * clamp(vDet.y + vDet.z + vDet.w + stoneK, 0.0, 1.0) * 0.75);
        ${
          o.rock
            ? `vec3 rw = triW(vWorldN);
        vec3 rp = vRest * uRockScale;
        vec3 rc = texture2D(uRockC, rp.zy).rgb * rw.x + texture2D(uRockC, rp.xz).rgb * rw.y + texture2D(uRockC, rp.xy).rgb * rw.z;
        vec3 rn = texture2D(uRockN, rp.zy).rgb * rw.x + texture2D(uRockN, rp.xz).rgb * rw.y + texture2D(uRockN, rp.xy).rgb * rw.z;
        float rl = dot(rc, vec3(0.3, 0.59, 0.11));
        sculptBase *= mix(vec3(1.0), rc / 0.22, 0.85 * (1.0 - vMat.x));
        gSlope.xy += (vec2(rockLum(rp + dFdx(rp), rw), rockLum(rp + dFdy(rp), rw)) - rl) * 0.3 * (1.0 - vMat.x) * detailFade;`
            : ''
        }
        diffuseColor.rgb *= sculptBase * cavity * mix(1.0, vMat.w, 0.45);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0), gFlash * 0.6);`,
      )
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor = clamp(vCol.a ${o.rock ? '* mix(1.0, rn.b + 0.25, 0.6)' : ''} + (0.5 - relief) * 0.12 * detailFade, ${o.rock ? '0.6' : '0.05'}, 1.0);`)
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vDet.x;')
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        normal = bumpN(-vViewPosition, normal, gSlope.xy, faceDirection);`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        totalEmissiveRadiance += (mix(painted, painted * mk, vMat.x) * uGlow * smoothstep(0.12, 0.95, vMat.z)) + gFlash * vec3(1.0, 0.95, 0.85) * 0.9;`,
      )
      .replace(
        '#include <aomap_fragment>',
        `reflectedLight.indirectDiffuse *= vMat.w;
        reflectedLight.indirectSpecular *= mix(0.25, 1.0, vMat.w * vMat.w);`,
      )
      .replace(
        '#include <opaque_fragment>',
        `{
          float fres = pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 3.0);
          outgoingLight += uEdge * fres * uRim * vMat.w;
        }
        #include <opaque_fragment>`,
      );
  };
  // Variants differ in their generated source, so they must not share a program.
  const key = `sculpt:${!!o.instanced}:${!!o.scenery}:${!!o.rock}:${!!o.sway}`;
  mat.customProgramCacheKey = () => key;
  if (inst) mat.defines = { ...mat.defines };
  return mat;
}

export interface SkinnedSculpt {
  root: THREE.Group;
  mesh: THREE.SkinnedMesh;
  bones: Record<string, THREE.Bone>;
}

/** Builds a skinned instance of a model: its own skeleton over the shared geometry. */
export function skinnedSculpt(name: string, material: THREE.Material): SkinnedSculpt {
  const g = sculptGeometry(name);
  const list = heads[name].bones;
  if (!list) throw new Error(`model "${name}" has no skeleton`);
  const bones: Record<string, THREE.Bone> = {};
  const at: Record<string, [number, number, number]> = {};
  const root = new THREE.Group();
  const order: THREE.Bone[] = [];
  for (const [id, parent, p] of list) {
    const b = new THREE.Bone();
    b.name = id;
    const q = parent ? at[parent] : [0, 0, 0];
    b.position.set(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
    (parent ? bones[parent] : root).add(b);
    bones[id] = b;
    at[id] = p;
    order.push(b);
  }
  const mesh = new THREE.SkinnedMesh(g, material);
  root.add(mesh);
  root.updateMatrixWorld(true);
  mesh.bind(new THREE.Skeleton(order), new THREE.Matrix4());
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  // Poses move far from the rest bounds, and there are only ever a few on screen.
  mesh.frustumCulled = false;
  return { root, mesh, bones };
}

/** A rigid instance of a model. */
export function staticSculpt(name: string, material: THREE.Material): THREE.Mesh {
  const m = new THREE.Mesh(sculptGeometry(name), material);
  m.castShadow = true;
  m.receiveShadow = true;
  return m;
}
