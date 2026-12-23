import * as THREE from 'three';
import { globalUniforms, terrainY } from '../procgen/Shaders';
import type { ParticleSystem, SpriteBatch } from './ProjectileSystem';
import { ATLAS } from '../procgen/ModelFactory';

interface Shard {
  x: number;
  y: number;
  z: number;
  trail: number;
  size: number;
  spin: number;
  /** Being drawn in by the magnet. */
  pulled: boolean;
}

const CAPACITY = 96;
const COLLECT_R = 1.5;
const MAGNET_R = 3.4;

/**
 * Chronocore shards: trails of floating crystals that mark the safest line
 * through the course. Collecting every shard of a trail pays a bonus.
 */
export class ShardField {
  readonly mesh: THREE.InstancedMesh;
  private readonly items: Shard[] = [];
  private readonly got = new Map<number, number>();
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly e = new THREE.Euler();
  private readonly v = new THREE.Vector3();
  private readonly s = new THREE.Vector3();
  /** `streak` counts shards taken from this trail; `complete` when it was the last of a full set. */
  onCollect: (x: number, y: number, z: number, streak: number, complete: boolean) => void = () => {};

  constructor() {
    const geo = new THREE.OctahedronGeometry(0.42, 0).scale(0.72, 1.25, 0.72);
    const mat = new THREE.MeshStandardMaterial({ color: 0xffc25a, emissive: 0xff9a2a, emissiveIntensity: 1.5, roughness: 0.12, metalness: 0.35, flatShading: true });
    this.mesh = new THREE.InstancedMesh(geo, mat, CAPACITY);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = true;
    this.mesh.count = 0;
  }

  spawn(x: number, y: number, trail: number, size: number, z = -190): void {
    if (this.items.length >= CAPACITY) return;
    // Never bury a shard in rising ground.
    const ground = terrainY(x, 0, globalUniforms.uScroll.value + (0 - z));
    this.items.push({ x, y: Math.max(y, ground + 0.9), z, trail, size, spin: Math.random() * 6, pulled: false });
  }

  clear(): void {
    this.items.length = 0;
    this.got.clear();
    this.mesh.count = 0;
  }

  update(dt: number, rail: number, time: number, px: number, py: number, pz: number, canCollect: boolean, fx: ParticleSystem, batch: SpriteBatch): void {
    let n = 0;
    for (let i = this.items.length - 1; i >= 0; i--) {
      const it = this.items[i];
      it.z += rail * dt;
      if (canCollect) {
        const dx = px - it.x;
        const dy = py - it.y;
        const dz = pz - it.z;
        const flat = Math.hypot(dx, dy);
        if (!it.pulled && flat < MAGNET_R && Math.abs(dz) < 7) it.pulled = true;
        if (it.pulled) {
          const k = Math.min(1, dt * 11);
          it.x += dx * k;
          it.y += dy * k;
          it.z += dz * k * 0.6;
        }
        if (flat < COLLECT_R && Math.abs(dz) < 1.8) {
          const got = (this.got.get(it.trail) ?? 0) + 1;
          this.got.set(it.trail, got);
          const complete = got >= it.size;
          if (complete) this.got.delete(it.trail);
          fx.burst(it.x, it.y, it.z, complete ? 18 : 7, complete ? 11 : 6, 2, 1.4, 0.6, 0.4);
          this.onCollect(it.x, it.y, it.z, got, complete);
          this.items.splice(i, 1);
          continue;
        }
      }
      if (it.z > 9) {
        this.items.splice(i, 1);
        continue;
      }
      const bob = Math.sin(time * 3 + it.spin) * 0.12;
      const drop = Math.max(0, -it.z - 30);
      this.q.setFromEuler(this.e.set(0.25, time * 2.6 + it.spin, 0));
      this.m.compose(this.v.set(it.x, it.y + bob - drop * drop * 0.0012, it.z), this.q, this.s.setScalar(1));
      this.mesh.setMatrixAt(n++, this.m);
      if (it.z > -110) batch.push(it.x, it.y + bob - drop * drop * 0.0012, it.z, ATLAS.SPARK, 1.7, 1.7, time * 0.8 + it.spin, 1.6, 1.05, 0.45, 0.5);
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
