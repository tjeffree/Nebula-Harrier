import * as THREE from 'three';
import { createSculptMaterial, sculptGeometry, type SculptMaterial } from './Sculpts';
import type { PropKind } from './SectorBuilder';
import { globalUniforms } from './Shaders';

/**
 * One kind of scenery: one instanced mesh per sculpted variant. Props in the
 * flight lane are solid. Most collide as an upright cylinder of `hitW` radius
 * and `hitH` height; gates (arches, temple portals) span the lane and are
 * solid everywhere except their opening. All in units of the prop's scale.
 */
export interface PropMeshes {
  kind: PropKind;
  variants: THREE.InstancedMesh[];
  hitW: number;
  hitH: number;
  /** Opening of a gate: half width and height of the gap, half width of the whole. */
  gate?: { halfW: number; height: number; outer: number };
  /** Takes the biome rock colour. */
  rockTint: boolean;
  /** Faces the camera (stone heads, gates) rather than turning freely. */
  facing: 'free' | 'loose' | 'locked';
  /** Sinks slightly so uneven bases never float. */
  sink: number;
  /** Tinted from the biome's accent colours (caps, hats) rather than its plants. */
  accent: boolean;
}

interface Def {
  models: string[];
  hitW?: number;
  hitH?: number;
  gate?: PropMeshes['gate'];
  rock?: boolean;
  facing?: PropMeshes['facing'];
  sink?: number;
  /** Foliage: double-sided and swaying in the wind by this much. */
  sway?: number;
  glow?: number;
  accent?: boolean;
}

const DEFS: Record<PropKind, Def> = {
  spire: { models: ['spire0', 'spire1'], hitW: 1.05, hitH: 6.0, rock: true, sink: 0.1 },
  stack: { models: ['stack0', 'stack1'], hitW: 1.4, hitH: 6.6, rock: true },
  boulder: { models: ['boulder0', 'boulder1'], hitW: 0.7, hitH: 0.9, rock: true, sink: 0.12 },
  arch: { models: ['arch'], gate: { halfW: 5.0, height: 7.9, outer: 9.5 }, rock: true, facing: 'locked' },
  palm: { models: ['palm0', 'palm1'], hitW: 0.4, hitH: 6.8, sway: 0.0022 },
  fern: { models: ['fern'], hitW: 0, hitH: 0, sway: 0.03 },
  broadleaf: { models: ['broadleaf'], hitW: 0, hitH: 0, sway: 0.03 },
  shroom: { models: ['shroom0', 'shroom1'], hitW: 0.8, hitH: 5.6, glow: 3, accent: true },
  column: { models: ['column0', 'column1'], hitW: 0.8, hitH: 7.4 },
  portal: { models: ['portal'], gate: { halfW: 5.0, height: 8.6, outer: 9.4 }, facing: 'locked', glow: 4 },
  moai: { models: ['moai'], hitW: 1.2, hitH: 4.8, facing: 'loose', accent: true },
  basalt: { models: ['basalt0', 'basalt1'], hitW: 1.4, hitH: 5.2, rock: true, sink: 0.1, glow: 5 },
  deadtree: { models: ['deadtree'], hitW: 0.4, hitH: 3.6 },
  crystal: { models: ['crystal'], hitW: 0.6, hitH: 2.2, glow: 4, accent: true },
};

/** Builds every scenery kind. */
export function createPropMeshes(capacity: number): PropMeshes[] {
  const g = globalUniforms;
  return (Object.keys(DEFS) as PropKind[]).map((kind) => {
    const d = DEFS[kind];
    const mat: SculptMaterial = createSculptMaterial({
      scenery: true,
      stone: d.sway ? 0 : 1,
      detailScale: d.sway ? 1.2 : 0.7,
      detailDepth: d.sway ? 0.01 : 0.04,
      rimStrength: 0.06,
      glow: d.glow ?? 0,
      doubleSided: !!d.sway,
      rock: d.rock ? { c: g.uRockC, n: g.uRockN, scale: 0.26 } : undefined,
      sway: d.sway ? { time: g.uTime, amount: d.sway } : undefined,
    });
    const variants = d.models.map((name) => {
      const m = new THREE.InstancedMesh(sculptGeometry(name), mat, capacity);
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.setColorAt(0, new THREE.Color(1, 1, 1));
      m.instanceColor!.setUsage(THREE.DynamicDrawUsage);
      m.count = 0;
      m.visible = false;
      m.frustumCulled = false;
      m.castShadow = true;
      m.receiveShadow = true;
      return m;
    });
    return { kind, variants, hitW: d.hitW ?? 0, hitH: d.hitH ?? 0, gate: d.gate, rockTint: !!d.rock, facing: d.facing ?? 'free', sink: d.sink ?? 0, accent: !!d.accent };
  });
}
