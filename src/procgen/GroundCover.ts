import * as THREE from 'three';
import type { Biome } from './SectorBuilder';
import { TERRAIN_GLSL, globalUniforms } from './Shaders';

/**
 * Dense ground cover: thousands of small tufts, pebbles and buttons that hug
 * the terrain. Instances sit on a fixed jittered grid that wraps around the
 * rail in the vertex shader, so the whole field costs one static draw call per
 * layer and no per-frame CPU work.
 */
export type CoverKind = 'grass' | 'reed' | 'pebble' | 'button' | 'flower';

export interface CoverLayer {
  kind: CoverKind;
  colorA: number;
  colorB: number;
  /** Share of grid cells that grow something, 0..1. */
  density: number;
  size: number;
  /** HDR self-glow (spore buttons, embers). */
  glow?: number;
  /** Keeps the flight lane itself clearer: half width with thinned cover. */
  clear?: number;
}

/** Depth of the wrapped field, and its half width. */
const DEPTH = 96;
const HALF_W = 44;
const MAX_LAYERS = 3;
const COUNT = 9000;

function blades(n: number, height: number, width: number, spread: number, lean: number): THREE.BufferGeometry {
  const pos: number[] = [];
  const tip: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + i * 1.7;
    const r = spread * (0.3 + 0.7 * ((i * 0.618) % 1));
    const h = height * (0.6 + 0.4 * ((i * 0.377) % 1));
    const cx = Math.cos(a) * r;
    const cz = Math.sin(a) * r;
    const fx = -Math.sin(a * 2.3) * width;
    const fz = Math.cos(a * 2.3) * width;
    const lx = Math.cos(a) * lean * h;
    const lz = Math.sin(a) * lean * h;
    const b = pos.length / 3;
    pos.push(cx - fx, 0, cz - fz, cx + fx, 0, cz + fz);
    pos.push(cx + lx * 0.35 - fx * 0.7, h * 0.55, cz + lz * 0.35 - fz * 0.7, cx + lx * 0.35 + fx * 0.7, h * 0.55, cz + lz * 0.35 + fz * 0.7);
    pos.push(cx + lx, h, cz + lz);
    tip.push(0, 0, 0.55, 0.55, 1);
    idx.push(b, b + 1, b + 2, b + 1, b + 3, b + 2, b + 2, b + 3, b + 4);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aTip', new THREE.Float32BufferAttribute(tip, 1));
  g.setIndex(idx);
  return g;
}

function solid(src: THREE.BufferGeometry, tip: (y: number) => number): THREE.BufferGeometry {
  const p = src.attributes.position as THREE.BufferAttribute;
  const t = new Float32Array(p.count);
  for (let i = 0; i < p.count; i++) t[i] = tip(p.getY(i));
  src.setAttribute('aTip', new THREE.BufferAttribute(t, 1));
  src.deleteAttribute('uv');
  return src;
}

const SHAPES: Record<CoverKind, () => THREE.BufferGeometry> = {
  grass: () => blades(9, 0.62, 0.032, 0.3, 0.45),
  reed: () => blades(6, 1.15, 0.026, 0.18, 0.22),
  pebble: () => solid(new THREE.IcosahedronGeometry(0.2, 0).scale(1.3, 0.7, 1), (y) => 0.4 + y * 2),
  button: () => solid(new THREE.SphereGeometry(0.16, 9, 5, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, 0.16, 0), (y) => y * 3),
  flower: () => {
    const g = blades(5, 0.5, 0.02, 0.1, 0.35);
    const pos = Array.from(g.attributes.position.array);
    const tip = Array.from(g.attributes.aTip.array);
    const idx = Array.from(g.index!.array);
    // Five petals on each of three stems; tip = 2 marks the bloom colour.
    for (const [cx, cz, h] of [[0.08, 0.04, 0.5], [-0.12, 0.08, 0.4], [0.02, -0.13, 0.45]]) {
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        const b = pos.length / 3;
        pos.push(cx, h, cz, cx + Math.cos(a - 0.5) * 0.09, h + 0.05, cz + Math.sin(a - 0.5) * 0.09, cx + Math.cos(a + 0.5) * 0.09, h + 0.05, cz + Math.sin(a + 0.5) * 0.09);
        tip.push(2, 2, 2);
        idx.push(b, b + 1, b + 2);
      }
    }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('aTip', new THREE.Float32BufferAttribute(tip, 1));
    g.setIndex(idx);
    return g;
  },
};

interface LayerMesh {
  mesh: THREE.Mesh;
  u: {
    uColA: { value: THREE.Color };
    uColB: { value: THREE.Color };
    uDensity: { value: number };
    uSize: { value: number };
    uGlowC: { value: number };
    uClear: { value: number };
    uSoft: { value: number };
  };
}

export class GroundCover {
  readonly group = new THREE.Group();
  private readonly shapes = new Map<CoverKind, THREE.InstancedBufferGeometry>();
  private readonly layers: LayerMesh[] = [];
  private readonly seeds: THREE.InstancedBufferAttribute;
  private quality = 1;

  constructor() {
    // Jittered grid over the wrapped field, in random order so that drawing
    // fewer instances thins the cover evenly.
    const cols = Math.round(Math.sqrt((COUNT * HALF_W * 2) / DEPTH));
    const rows = Math.floor(COUNT / cols);
    const cells: [number, number, number, number][] = [];
    let s = 1234567;
    const rnd = () => {
      s = (Math.imul(s, 1103515245) + 12345) & 0x7fffffff;
      return s / 0x7fffffff;
    };
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) cells.push([((i + rnd()) / cols - 0.5) * HALF_W * 2, ((j + rnd()) / rows) * DEPTH, rnd(), rnd()]);
    for (let i = cells.length - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      [cells[i], cells[j]] = [cells[j], cells[i]];
    }
    this.seeds = new THREE.InstancedBufferAttribute(new Float32Array(cells.flat()), 4);
    for (let i = 0; i < MAX_LAYERS; i++) this.layers.push(this.makeLayer(i));
  }

  private makeLayer(i: number): LayerMesh {
    const u: LayerMesh['u'] = {
      uColA: { value: new THREE.Color() },
      uColB: { value: new THREE.Color() },
      uDensity: { value: 0 },
      uSize: { value: 1 },
      uGlowC: { value: 0 },
      uClear: { value: 0 },
      uSoft: { value: 1 },
    };
    const g = globalUniforms;
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0, side: THREE.DoubleSide, envMapIntensity: 0.5 });
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, u, { uScroll: g.uScroll, uTime: g.uTime, uWater: g.uWater, uWall: g.uWall, uLayer: { value: i } });
      sh.vertexShader = sh.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
          attribute float aTip;
          attribute vec4 aSeed;
          uniform float uScroll, uTime, uDensity, uSize, uClear, uLayer, uSoft;
          varying float vTip;
          varying vec2 vRnd;
          ${TERRAIN_GLSL}`,
        )
        .replace(
          '#include <beginnormal_vertex>',
          `// Wrap the cell along the rail, then keep its random identity per wrap.
          float cz = aSeed.y + uScroll + uLayer * 31.7;
          float zv = 9.0 - mod(-cz, ${DEPTH.toFixed(1)});
          float zs = zv - uScroll;
          vec4 rnd = fract(aSeed.zwzw * vec4(1.0, 1.0, 7.31, 5.17) + uLayer * vec4(0.37, 0.71, 0.13, 0.59) + floor(-cz / ${DEPTH.toFixed(1)}) * vec4(0.731, 0.317, 0.553, 0.911));
          float xv = aSeed.x + (rnd.z - 0.5) * 1.2;
          float hV = rawH(xv, zs);
          float hx = rawH(xv + 0.6, zs) - rawH(xv - 0.6, zs), hz = rawH(xv, zs + 0.6) - rawH(xv, zs - 0.6);
          float steep = length(vec2(hx, hz)) / 1.2;
          // Cover grows in drifts, avoids cliffs and water, and thins in the lane.
          float drift = 0.5 + 0.5 * sin(xv * 0.21 + zs * 0.13 + uLayer * 2.0) * sin(zs * 0.09 - xv * 0.17 + uLayer);
          float keep = step(rnd.x, uDensity * (0.35 + 1.1 * drift)) * step(steep, 0.75);
          keep *= uWater > 0.5 ? step(1.1, hV) : 1.0;
          keep *= mix(1.0, step(rnd.y, 0.22), step(abs(xv), uClear));
          float farFade = smoothstep(-86.0, -66.0, zv) * smoothstep(9.0, 6.0, zv);
          float sz = uSize * (0.65 + 0.7 * rnd.w) * keep * farFade;
          float ca = cos(rnd.y * 6.283), sa = sin(rnd.y * 6.283);
          vec3 pl = vec3(position.x * ca - position.z * sa, position.y, position.x * sa + position.z * ca) * sz;
          float wind = sin(uTime * 2.1 + xv * 0.35 + zs * 0.25) * 0.5 + sin(uTime * 3.7 + zs * 0.6) * 0.25;
          pl.xz += vec2(wind, 0.45) * min(aTip, 1.0) * min(aTip, 1.0) * 0.16 * sz * uSoft;
          vTip = aTip;
          vRnd = rnd.zw;
          // Blades take the ground's normal, softened, so lighting matches the terrain.
          vec3 objectNormal = uSoft > 0.5 ? normalize(vec3(-hx, 1.6, -hz)) : normalize(vec3(normal.x * ca - normal.z * sa, normal.y, normal.x * sa + normal.z * ca));`,
        )
        .replace(
          '#include <begin_vertex>',
          `float dC = max(0.0, -zv - 30.0);
          vec3 transformed = vec3(xv, hV - dC * dC * 0.0012 - 0.02, zv) + pl;
          if (sz <= 0.001) transformed = vec3(0.0, -500.0, 0.0);`,
        );
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform vec3 uColA, uColB;\nuniform float uGlowC, uSoft;\nvarying float vTip;\nvarying vec2 vRnd;')
        .replace(
          '#include <color_fragment>',
          `vec3 cc = mix(uColA, uColB, vRnd.x);
          float bloom = step(1.5, vTip);
          vec3 petal = mix(vec3(0.95, 0.75, 0.2), vec3(0.9, 0.3, 0.45), step(0.5, vRnd.y));
          diffuseColor.rgb = mix(cc * mix(0.35, 1.25, clamp(vTip, 0.0, 1.0)), petal, bloom) * (0.75 + 0.5 * vRnd.y);`,
        )
        // Thin leaves let the low sun through.
        .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nif (uSoft > 0.5) normal = normalize(vNormal);')
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
          totalEmissiveRadiance += diffuseColor.rgb * uGlowC * clamp(vTip, 0.0, 1.0);`,
        )
        .replace(
          '#include <lights_fragment_end>',
          `#include <lights_fragment_end>
          #if NUM_DIR_LIGHTS > 0
          float through = pow(saturate(dot(-normalize(vViewPosition), directionalLights[0].direction)), 3.0);
          reflectedLight.directDiffuse += diffuseColor.rgb * directionalLights[0].color * through * 0.22 * uSoft * clamp(vTip, 0.0, 1.0);
          #endif`,
        );
    };
    mat.customProgramCacheKey = () => 'cover';
    const mesh = new THREE.Mesh(this.shape('grass'), mat);
    mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    mesh.visible = false;
    this.group.add(mesh);
    return { mesh, u };
  }

  private shape(kind: CoverKind): THREE.InstancedBufferGeometry {
    let g = this.shapes.get(kind);
    if (!g) {
      const src = SHAPES[kind]();
      if (!src.attributes.normal) src.computeVertexNormals();
      g = new THREE.InstancedBufferGeometry();
      g.index = src.index;
      for (const [k, a] of Object.entries(src.attributes)) g.setAttribute(k, a);
      g.setAttribute('aSeed', this.seeds);
      this.shapes.set(kind, g);
    }
    return g;
  }

  setBiome(b: Biome): void {
    this.layers.forEach((l, i) => {
      const c = b.cover[i];
      l.mesh.visible = !!c;
      if (!c) return;
      l.mesh.geometry = this.shape(c.kind);
      l.u.uColA.value.set(c.colorA);
      l.u.uColB.value.set(c.colorB);
      l.u.uDensity.value = c.density;
      l.u.uSize.value = c.size;
      l.u.uGlowC.value = c.glow ?? 0;
      l.u.uClear.value = c.clear ?? 0;
      l.u.uSoft.value = c.kind === 'pebble' || c.kind === 'button' ? 0 : 1;
    });
    this.setQuality(this.quality);
  }

  /** 0..1: thins the cover on slower devices. */
  setQuality(q: number): void {
    this.quality = q;
    const n = Math.floor(this.seeds.count * (0.3 + 0.7 * q));
    for (const g of this.shapes.values()) g.instanceCount = n;
  }
}
