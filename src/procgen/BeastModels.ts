import * as THREE from 'three';
import { createSculptMaterial, sculptGeometry, skinnedSculpt, staticSculpt, type SculptMaterial, type SculptMaterialOptions } from './Sculpts';
import type { BossKind } from './SectorBuilder';

// Every creature faces +Z in model space (toward the camera when charging).
// The sculpts themselves live in tools/sculpt/beasts.mjs.

export interface SwarmMeshes {
  /** Razorwing torso + head; wings are separate so they can flap. */
  flockBody: THREE.InstancedMesh;
  wingL: THREE.InstancedMesh;
  wingR: THREE.InstancedMesh;
  /** Leaping spinefish. */
  leaper: THREE.InstancedMesh;
}

function instanced(name: string, capacity: number, mat: SculptMaterial): THREE.InstancedMesh {
  const m = new THREE.InstancedMesh(sculptGeometry(name), mat, capacity);
  m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  m.setColorAt(0, new THREE.Color(1, 1, 1));
  m.instanceColor!.setUsage(THREE.DynamicDrawUsage);
  m.count = 0;
  m.frustumCulled = false;
  m.castShadow = true;
  return m;
}

export function createSwarmMeshes(): SwarmMeshes {
  const mat = () => createSculptMaterial({ instanced: true, detailScale: 1.6, detailDepth: 0.03, glow: 6 });
  return {
    flockBody: instanced('razorwing', 128, mat()),
    wingL: instanced('razorwing_wingL', 128, mat()),
    wingR: instanced('razorwing_wingR', 128, mat()),
    leaper: instanced('leaper', 64, mat()),
  };
}

// ---------------------------------------------------------------------------
// Heads
// ---------------------------------------------------------------------------
export type HeadKind = 'drake' | 'wyvern' | 'serpent' | 'sea' | 'hydra' | 'crawler';

export interface HeadModel {
  root: THREE.Group;
  jaw: THREE.Object3D;
  /** Where breath and bolts leave the mouth. */
  mouth: THREE.Object3D;
}

function buildHead(kind: HeadKind, mat: THREE.Material): HeadModel {
  const s = skinnedSculpt(`head_${kind}`, mat);
  const mouth = new THREE.Object3D();
  mouth.position.set(0, -0.3, 1.6);
  s.root.add(mouth);
  return { root: s.root, jaw: s.bones.jaw, mouth };
}

const hideMaterial = (hide: number, marking: number, o: SculptMaterialOptions = {}) =>
  createSculptMaterial({ base: hide, mark: marking, rim: marking, rimStrength: 0.22, detailScale: 1.1, detailDepth: 0.03, ...o });

/**
 * A chain of free bones under one continuous skin. Each frame the owner writes
 * the joint positions; {@link pose} orients every bone along the curve.
 */
export class Spine {
  readonly root: THREE.Group;
  readonly bones: Record<string, THREE.Bone>;
  private readonly chain: THREE.Bone[] = [];
  private readonly look = new THREE.Vector3();

  constructor(name: string, count: number, mat: THREE.Material) {
    const s = skinnedSculpt(name, mat);
    this.root = s.root;
    this.bones = s.bones;
    for (let i = 0; i < count; i++) this.chain.push(s.bones[`s${i}`]);
  }

  /** `pts[i]` is the world position of joint i, head first. */
  pose(pts: readonly THREE.Vector3[]): void {
    const c = this.chain;
    for (let i = 0; i < c.length; i++) {
      c[i].position.copy(pts[i]);
      // Tangent through the neighbours, so the skin bends smoothly across joints.
      const a = pts[Math.max(0, i - 1)];
      const b = pts[Math.min(c.length - 1, i + 1)];
      this.look.subVectors(a, b);
      if (this.look.lengthSq() < 1e-8) this.look.set(0, 0, 1);
      c[i].lookAt(this.look.add(pts[i]));
    }
  }
}

// ---------------------------------------------------------------------------
// Serpent
// ---------------------------------------------------------------------------
export interface SerpentModel {
  head: HeadModel;
  body: Spine;
  materials: SculptMaterial[];
}

export const SERPENT_JOINTS = 10;

export function createSerpentModel(hide: number, marking: number, aquatic: boolean): SerpentModel {
  const mat = hideMaterial(hide, marking);
  return {
    head: buildHead(aquatic ? 'sea' : 'serpent', mat),
    body: new Spine(aquatic ? 'serpent_sea' : 'serpent_land', SERPENT_JOINTS, mat),
    materials: [mat],
  };
}

// --- Hydra stalk: a long neck rising from a burrow, spitting from a frilled head.
export interface StalkModel {
  root: THREE.Group;
  neck: THREE.Bone[];
  head: HeadModel;
  /** Hide (whole creature) and the head's own copy, whose glow telegraphs the shot. */
  materials: SculptMaterial[];
  headMat: SculptMaterial;
}

export function createStalkModel(hide: number, marking: number, rock: number): StalkModel {
  const mat = hideMaterial(hide, marking);
  const headMat = hideMaterial(hide, marking);
  const baseMat = createSculptMaterial({ base: rock, stone: 1, rimStrength: 0.1 });
  const s = skinnedSculpt('stalk', mat);
  s.root.add(staticSculpt('stalk_base', baseMat));
  const neck = Array.from({ length: 7 }, (_, i) => s.bones[`n${i}`]);
  const head = buildHead('hydra', headMat);
  head.root.position.set(0, 0.62, 0.15);
  head.root.scale.setScalar(0.95);
  neck[6].add(head.root);
  return { root: s.root, neck, head, materials: [mat, headMat, baseMat], headMat };
}

// --- One-eyed mammoth: shaggy, tusked and armoured with bony plates. -----------
export interface MammothModel {
  root: THREE.Group;
  head: THREE.Object3D;
  trunk: THREE.Object3D[];
  /** Hip pivots: front-left, front-right, back-left, back-right. */
  legs: THREE.Object3D[];
  knees: THREE.Object3D[];
  /** Breakable armour: two tusks, the brow plate and two shoulder plates. */
  parts: THREE.Mesh[];
  /** Hit-sphere centres of the parts, in each part's own space. */
  partCentres: THREE.Vector3[];
  partMats: SculptMaterial[];
  mouth: THREE.Object3D;
  materials: SculptMaterial[];
}

export function createMammothModel(hide: number, marking: number): MammothModel {
  const mat = hideMaterial(hide, marking, { detailScale: 0.55, detailDepth: 0.06, rimStrength: 0.3 });
  const s = skinnedSculpt('mammoth', mat);
  const b = s.bones;
  const mouth = new THREE.Object3D();
  mouth.position.set(0, -0.4, 1.6);
  b.head.add(mouth);
  const parts: THREE.Mesh[] = [];
  const partMats: SculptMaterial[] = [];
  const add = (name: string, parent: THREE.Object3D) => {
    const m = createSculptMaterial({ mark: marking, stone: 0.6, detailScale: 0.8, detailDepth: 0.03 });
    const p = staticSculpt(`mammoth_${name}`, m);
    parent.add(p);
    parts.push(p);
    partMats.push(m);
  };
  add('tuskL', b.head);
  add('tuskR', b.head);
  add('brow', b.head);
  add('plateL', b.body);
  add('plateR', b.body);
  const partCentres = parts.map((p) => p.geometry.boundingSphere!.center.clone());
  const at = (k: string) => ['FL', 'FR', 'BL', 'BR'].map((n) => b[`${k}${n}`]);
  return { root: s.root, head: b.head, trunk: [0, 1, 2, 3, 4, 5].map((i) => b[`t${i}`]), legs: at('hip'), knees: at('knee'), parts, partCentres, partMats, mouth, materials: [mat] };
}

// ---------------------------------------------------------------------------
// Bosses
// ---------------------------------------------------------------------------
export interface BeastBossModel {
  head: HeadModel;
  /** Joint 0 is the head; the rest trail behind it. */
  body: Spine;
  /** Shoulder and wrist joints (left, right), if winged. */
  wings: THREE.Object3D[];
  wingTips: THREE.Object3D[];
  /** Leg pivots (crawler), left and right alternating. */
  legs: THREE.Object3D[];
  segRadius: number;
  materials: SculptMaterial[];
}

export const BOSS_SEGMENTS = 13;
const BOSS_HEAD: Record<Exclude<BossKind, 'stonehead'>, HeadKind> = {
  leviathan: 'sea',
  wyvern: 'wyvern',
  crawler: 'crawler',
  serpent: 'serpent',
  firedrake: 'drake',
};

/** Giant beasts in the Space Harrier mould, dressed per biome. */
export function createBeastBossModel(kind: Exclude<BossKind, 'stonehead'>, hide: number, marking: number): BeastBossModel {
  const mat = hideMaterial(hide, marking, { detailScale: 0.42, detailDepth: 0.08, rimStrength: 0.4, glow: 5 });
  const headMat = hideMaterial(hide, marking, { detailScale: 0.9, detailDepth: 0.035, rimStrength: 0.4, glow: 6 });
  const head = buildHead(BOSS_HEAD[kind], headMat);
  head.root.scale.setScalar(2.5);
  const body = new Spine(`boss_${kind}`, BOSS_SEGMENTS + 1, mat);
  const b = body.bones;
  const legs: THREE.Object3D[] = [];
  for (let i = 1; i <= 10 && b[`legL${i}`]; i++) legs.push(b[`legL${i}`], b[`legR${i}`]);
  return {
    head,
    body,
    wings: b.wingL ? [b.wingL, b.wingR] : [],
    wingTips: b.tipL ? [b.tipL, b.tipR] : [],
    legs,
    segRadius: 1.55,
    materials: [mat, headMat],
  };
}

/** The Elder Idol: a vast floating stone head ringed by four rune-stones. */
export interface IdolModel {
  root: THREE.Group;
  jaw: THREE.Object3D;
  mouth: THREE.Object3D;
  /** The whole head (its painted eyes, throat and tattoos glow through uGlow). */
  stoneMat: SculptMaterial;
  /** Orbiting rune-stone pivots (each holds one breakable stone). */
  orbit: THREE.Group;
  runes: THREE.Mesh[];
  runeMats: SculptMaterial[];
  /** Glowing fissures revealed as it cracks. */
  cracks: THREE.Mesh[];
  materials: SculptMaterial[];
}

export function createIdolModel(glowColor: number): IdolModel {
  const stoneMat = createSculptMaterial({ mark: glowColor, stone: 1, detailScale: 0.35, detailDepth: 0.09, rimStrength: 0.25, glow: 4 });
  const crackMat = createSculptMaterial({ mark: glowColor, glow: 7 });
  const s = skinnedSculpt('idol', stoneMat);
  const mouth = new THREE.Object3D();
  mouth.position.set(0, -2.1, 2.6);
  s.root.add(mouth);
  const cracks = ['fissures0', 'fissures1'].map((n) => {
    const m = staticSculpt(n, crackMat);
    m.visible = false;
    m.castShadow = false;
    s.root.add(m);
    return m;
  });
  const orbit = new THREE.Group();
  s.root.add(orbit);
  const runes: THREE.Mesh[] = [];
  const runeMats: SculptMaterial[] = [];
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    const m = createSculptMaterial({ mark: glowColor, stone: 1, detailScale: 0.6, detailDepth: 0.05, rim: glowColor, rimStrength: 0.5, glow: 4 });
    const r = staticSculpt('rune', m);
    r.position.set(Math.cos(a) * 6.2, Math.sin(a) * 6.2, 0.5);
    r.scale.setScalar(1.15);
    orbit.add(r);
    runes.push(r);
    runeMats.push(m);
  }
  return { root: s.root, jaw: s.bones.jaw, mouth, stoneMat, orbit, runes, runeMats, cracks, materials: [stoneMat, crackMat] };
}
