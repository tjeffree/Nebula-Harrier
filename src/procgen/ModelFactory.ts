import * as THREE from 'three';
import { createSculptMaterial, skinnedSculpt, type SculptMaterial } from './Sculpts';
import { createBlobShadowMaterial, createGroundMaterial, createSkyMaterial } from './Shaders';

/** Baked atlas layout (4x4). Must match tools/bake-sprites.mjs. */
export const ATLAS = {
  COLS: 4,
  PLAYER_BOLT: 0,
  ENEMY_ORB: 1,
  ENEMY_NEEDLE: 2,
  SPARK: 3,
  EXPLOSION_START: 4,
  EXPLOSION_FRAMES: 8,
  MINE: 12,
  FLOCK_LOD: 13,
  RING: 14,
  PUFF: 15,
} as const;

/** Loads the baked sprite atlas, falling back to a runtime-drawn atlas if missing. */
export function loadAtlas(): THREE.Texture {
  const tex = new THREE.TextureLoader().load(
    `${import.meta.env.BASE_URL}sprites/atlas.png`,
    undefined,
    undefined,
    () => {
      console.warn('[atlas] baked atlas missing; run `npm run bake`. Using runtime fallback.');
      tex.image = drawFallbackAtlas();
      tex.needsUpdate = true;
    },
  );
  // The atlas holds encoded channels (and sRGB fire in the flipbook, which the shader decodes).
  tex.colorSpace = THREE.NoColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  return tex;
}

/** Plain tinted discs in the same R=whiteness / G=brightness encoding as the bake. */
function drawFallbackAtlas(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  for (let i = 0; i < 16; i++) {
    const x = (i % 4) * 64 + 32;
    const y = Math.floor(i / 4) * 64 + 32;
    const hot = i >= ATLAS.EXPLOSION_START && i < ATLAS.EXPLOSION_START + ATLAS.EXPLOSION_FRAMES;
    const grad = g.createRadialGradient(x, y, 0, x, y, 28);
    grad.addColorStop(0, hot ? '#fff3c0' : '#ffffff');
    grad.addColorStop(0.5, hot ? '#ffa030' : '#00ff00');
    grad.addColorStop(1, hot ? 'rgba(255,90,30,0)' : 'rgba(0,255,0,0)');
    g.fillStyle = grad;
    g.fillRect(x - 32, y - 32, 64, 64);
  }
  return c;
}

/** Jet flame: a rippling additive plume with shock diamonds, white-hot at the nozzle. */
function createFlameMaterial(color: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(color) }, uPower: { value: 3 }, uPhase: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vN, vV;
      void main() {
        vUv = uv;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vN = normalize(normalMatrix * normal);
        vV = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uPower, uPhase;
      varying vec2 vUv;
      varying vec3 vN, vV;
      void main() {
        float t = 1.0 - vUv.y;
        float core = pow(abs(dot(normalize(vN), normalize(vV))), 1.6);
        float diamonds = 0.75 + 0.45 * pow(0.5 + 0.5 * cos((1.0 - t) * 26.0 - uPhase), 3.0) * t;
        float a = pow(t, 1.5) * core * diamonds;
        gl_FragColor = vec4(mix(uColor, vec3(1.0, 0.97, 0.9), pow(t, 3.0) * core) * a * uPower, 1.0);
      }`,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

// ---------------------------------------------------------------------------
// The heroine: a sky-adventurer in a flight jacket, cargo trousers and boots,
// goggles pushed up on her head, a long ponytail and scarf streaming behind,
// a brass twin-tank rocket pack, a blaster in her right hand and the
// hard-light whip emitter in her left. Sculpted in tools/sculpt/heroine.mjs.
// ---------------------------------------------------------------------------
export interface PlayerModel {
  root: THREE.Group;
  body: THREE.Object3D;
  chest: THREE.Object3D;
  head: THREE.Object3D;
  legL: THREE.Object3D;
  legR: THREE.Object3D;
  shinL: THREE.Object3D;
  shinR: THREE.Object3D;
  footL: THREE.Object3D;
  footR: THREE.Object3D;
  /** Whip arm (left). */
  armL: THREE.Object3D;
  foreL: THREE.Object3D;
  /** Gun arm (right). */
  armR: THREE.Object3D;
  /** Ponytail and scarf chains, for secondary motion. */
  hair: THREE.Object3D[];
  scarf: THREE.Object3D[];
  /** Tip of the whip emitter in her left hand. */
  whipHand: THREE.Object3D;
  nozzles: THREE.Object3D[];
  flames: THREE.Mesh[];
  muzzle: THREE.Object3D;
  material: SculptMaterial;
}

export function createPlayerModel(accent: number = 0xe8742c, trim: number = 0xffb35a): PlayerModel {
  const material = createSculptMaterial({ mark: accent, detailScale: 4.2, detailDepth: 0.006, rim: 0xffd2a8, rimStrength: 0.5, glow: 5 });
  const s = skinnedSculpt('heroine', material);
  const b = s.bones;
  const anchor = (bone: THREE.Bone, rest: [number, number, number]) => {
    // Anchors are authored in model space; bones rest unrotated, so subtract the bone's rest position.
    const o = new THREE.Object3D();
    const p = new THREE.Vector3();
    for (let q: THREE.Object3D | null = bone; q && q !== s.root; q = q.parent) p.add(q.position);
    o.position.set(...rest).sub(p);
    bone.add(o);
    return o;
  };
  const nozzles: THREE.Object3D[] = [];
  const flames: THREE.Mesh[] = [];
  for (const x of [-0.125, 0.125]) {
    const n = anchor(b.chest, [x, 1.05, 0.267]);
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.075, 1.15, 20, 1, true).translate(0, 0.575, 0), createFlameMaterial(trim));
    flame.rotation.x = Math.PI - 0.08;
    flame.renderOrder = 12;
    n.add(flame);
    nozzles.push(n);
    flames.push(flame);
  }
  return {
    root: s.root,
    body: b.body,
    chest: b.chest,
    head: b.head,
    legL: b.legL,
    legR: b.legR,
    shinL: b.shinL,
    shinR: b.shinR,
    footL: b.footL,
    footR: b.footR,
    armL: b.armL,
    foreL: b.foreL,
    armR: b.armR,
    hair: [0, 1, 2, 3, 4].map((i) => b[`hair${i}`]),
    scarf: [0, 1, 2, 3, 4].map((i) => b[`scarf${i}`]),
    whipHand: anchor(b.foreL, [-0.284, 0.915, -0.23]),
    nozzles,
    flames,
    muzzle: anchor(b.foreR, [0.237, 1.395, -0.8]),
    material,
  };
}

// ---------------------------------------------------------------------------
// Environment
// ---------------------------------------------------------------------------
export function createGround(): THREE.Mesh {
  // Wide enough to carry the valley walls out to the horizon; dense enough for the ridges.
  const geo = new THREE.PlaneGeometry(260, 200, 170, 220);
  geo.rotateX(-Math.PI / 2);
  // Bunch rows and columns toward the lane, where the detail is seen.
  const p = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i) / 130;
    const v = (100 - p.getZ(i)) / 200;
    p.setX(i, 130 * Math.sign(u) * (0.55 * Math.abs(u) + 0.45 * u * u));
    p.setZ(i, 100 - 200 * (0.6 * v + 0.4 * v * v));
  }
  const m = new THREE.Mesh(geo, createGroundMaterial());
  m.position.z = -90; // spans z = +10 .. -190
  m.frustumCulled = false;
  m.receiveShadow = true;
  m.renderOrder = -1;
  return m;
}

export function createSky(): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.SphereGeometry(600, 64, 32), createSkyMaterial());
  m.frustumCulled = false;
  m.renderOrder = -2;
  return m;
}

export function createBlobShadow(): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(2, 2);
  geo.rotateX(-Math.PI / 2);
  const m = new THREE.Mesh(geo, createBlobShadowMaterial());
  m.renderOrder = 1;
  return m;
}
