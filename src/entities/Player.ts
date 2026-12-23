import * as THREE from 'three';
import { bus } from '../core/EventBus';
import type { InputManager } from '../core/InputManager';
import type { SoundSynth } from '../audio/SoundSynth';
import { ATLAS, createPlayerModel, type PlayerModel } from '../procgen/ModelFactory';
import type { Archetype, RunStats } from '../roguelite/BoonRegistry';
import type { ParticleSystem, PlayerTarget, ProjectileSystem, SpriteBatch } from './ProjectileSystem';

/**
 * Flight feel: about 12 units/s flat out, reached in a quarter of a second, so
 * she can cross the lane in time to answer what is coming.
 */
export const ACCEL = 100.0;
export const DAMPING = 8.2;
/** Extra thrust when reversing, which kills the floaty turn-around. */
const COUNTER_THRUST = 1.6;
export const BOUNDS = { minX: -9.5, maxX: 9.5, minY: 0.2, maxY: 7.5 };
const GROUND_Y = 0.25;
/** Depth of the Harrier's rail plane; slightly ahead of z=0 so the full model stays in frame at max altitude. */
export const PLAYER_Z = -2.5;
const DASH_IMPULSE = 40;
/** Collision sphere centre sits at chest height above the feet. */
const CHEST = 0.9;

export interface PlayerUpdateContext {
  input: InputManager;
  projectiles: ProjectileSystem;
  particles: ParticleSystem;
  sfx: SoundSynth;
  camera: THREE.Camera;
  railSpeed: number;
  controlsEnabled: boolean;
  /** Soft aim-assist: returns a target point near the firing line, or null. */
  aimAssist?: (x: number, y: number, z: number) => THREE.Vector3 | null;
}

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _dir = new THREE.Vector3();
const _c = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

/** The Harrier: momentum physics, procedural running/banking, weapons, dash. */
export class Player implements PlayerTarget {
  model!: PlayerModel;
  readonly pos = new THREE.Vector3(0, BOUNDS.minY, PLAYER_Z);
  readonly vel = new THREE.Vector3();
  readonly radius = 0.55;
  hp = 100;
  alive = true;
  shieldUp = false;
  dashCooldownLeft = 0;
  stats!: RunStats;

  private fireCd = 0;
  private invuln = 0;
  private hitInvuln = 0;
  private shieldT = 0;
  private runPhase = 0;
  private dashSpin = 0;
  private dashSpinDir = 1;
  private jetAcc = 0;
  private sprayAcc = 0;
  private boltColor = 0xffd23f;
  private recoil = 0;
  private lean = 0;
  /** 1 just after an evade, fading out; drives the camera kick. */
  get dashKick(): number {
    return this.dashSpin;
  }
  /** Flying over open sea: skim instead of running. */
  overWater = false;
  /** Whip swing pose from the whip (-1..1), drives the left arm. */
  whipPose = 0;
  whipDrawn = false;
  /** Story mode: hits are a harmless bounce. */
  invincible = false;

  constructor(private readonly scene: THREE.Scene) {}

  get x(): number {
    return this.pos.x;
  }
  get y(): number {
    return this.pos.y + CHEST;
  }
  get z(): number {
    return this.pos.z;
  }

  setArchetype(a: Archetype): void {
    if (this.model) {
      this.scene.remove(this.model.root);
      this.model.material.dispose();
      for (const f of this.model.flames) (f.material as THREE.Material).dispose();
    }
    this.model = createPlayerModel(a.accent, a.trim);
    this.boltColor = a.bolt;
    this.scene.add(this.model.root);
  }

  applyStats(stats: RunStats, healFrac = 0): void {
    const prevMax = this.stats?.maxHp ?? stats.maxHp;
    this.stats = stats;
    if (stats.maxHp > prevMax) this.hp += stats.maxHp - prevMax;
    this.hp = Math.min(stats.maxHp, this.hp + stats.maxHp * healFrac);
  }

  reset(stats: RunStats): void {
    this.stats = stats;
    this.hp = stats.maxHp;
    this.alive = true;
    this.pos.set(0, BOUNDS.minY, PLAYER_Z);
    this.vel.set(0, 0, 0);
    this.invuln = 0;
    this.hitInvuln = 0;
    this.dashCooldownLeft = 0;
    this.shieldT = 0;
    this.shieldUp = false;
    this.model.root.visible = true;
  }

  vulnerable(): boolean {
    return this.alive && this.invuln <= 0 && this.hitInvuln <= 0;
  }

  takeDamage(amount: number): void {
    if (!this.vulnerable()) return;
    if (this.invincible) {
      this.hitInvuln = 1.2;
      bus.emit('player:hit', { damage: 0, hp: this.hp });
      return;
    }
    if (this.shieldUp) {
      this.shieldUp = false;
      this.shieldT = 0;
      this.hitInvuln = 0.6;
      bus.emit('player:hit', { damage: 0, hp: this.hp });
      return;
    }
    this.hp -= amount;
    this.hitInvuln = 0.9;
    bus.emit('player:hit', { damage: amount, hp: this.hp });
    if (this.hp <= 0) {
      this.hp = 0;
      this.alive = false;
      this.model.root.visible = false;
      bus.emit('player:died', {});
    }
  }

  update(dt: number, ctx: PlayerUpdateContext): void {
    if (!this.alive) return;
    const { input } = ctx;
    const s = this.stats;

    // --- Inertia model ---------------------------------------------------
    //   v(t+1) = (v(t) + a_input·Δt) · e^(−γ·Δt)
    //   p(t+1) = p(t) + v(t+1)·Δt
    let ax = ctx.controlsEnabled ? input.moveX * ACCEL : 0;
    let ay = ctx.controlsEnabled ? input.moveY * ACCEL : 0;
    if (ax * this.vel.x < 0) ax *= COUNTER_THRUST;
    if (ay * this.vel.y < 0) ay *= COUNTER_THRUST;
    const damp = Math.exp(-DAMPING * dt);
    this.vel.x = (this.vel.x + ax * dt) * damp;
    this.vel.y = (this.vel.y + ay * dt) * damp;

    // --- Evade / dash ------------------------------------------------------
    this.dashCooldownLeft = Math.max(0, this.dashCooldownLeft - dt);
    const dash = input.consumeDash(this.dashCooldownLeft <= 0);
    if (dash && ctx.controlsEnabled) {
      this.vel.x += dash.x * DASH_IMPULSE;
      this.vel.y += dash.y * DASH_IMPULSE;
      this.dashCooldownLeft = s.dashCooldown;
      this.invuln = Math.max(this.invuln, s.dashInvuln);
      this.dashSpin = 1;
      this.dashSpinDir = dash.x >= 0 ? -1 : 1;
      ctx.sfx.dash();
      bus.emit('player:dash', { x: this.pos.x, y: this.pos.y + CHEST });
      for (let i = 0; i < 14; i++) {
        ctx.particles.emit(
          this.pos.x + (Math.random() - 0.5),
          this.pos.y + CHEST + (Math.random() - 0.5) * 1.5,
          this.pos.z,
          -dash.x * 10 + (Math.random() - 0.5) * 3,
          -dash.y * 10 + (Math.random() - 0.5) * 3,
          4,
          0.45,
          0.9,
          0.2,
          0.92,
          0.97,
          1,
        );
      }
    }

    this.pos.x += this.vel.x * dt;
    this.pos.y += this.vel.y * dt;
    if (this.pos.x < BOUNDS.minX) {
      this.pos.x = BOUNDS.minX;
      this.vel.x = Math.max(0, this.vel.x);
    } else if (this.pos.x > BOUNDS.maxX) {
      this.pos.x = BOUNDS.maxX;
      this.vel.x = Math.min(0, this.vel.x);
    }
    if (this.pos.y < BOUNDS.minY) {
      this.pos.y = BOUNDS.minY;
      this.vel.y = Math.max(0, this.vel.y);
    } else if (this.pos.y > BOUNDS.maxY) {
      this.pos.y = BOUNDS.maxY;
      this.vel.y = Math.min(0, this.vel.y);
    }

    this.invuln = Math.max(0, this.invuln - dt);
    this.hitInvuln = Math.max(0, this.hitInvuln - dt);
    if (s.shieldInterval > 0 && !this.shieldUp) {
      this.shieldT += dt;
      if (this.shieldT >= s.shieldInterval) this.shieldUp = true;
    }

    // --- Weapons -----------------------------------------------------------
    this.fireCd -= dt;
    if (ctx.controlsEnabled && input.fire && this.fireCd <= 0) {
      this.fireCd = Math.max(this.fireCd + s.fireInterval, 0);
      this.fire(ctx);
    }
    if (this.fireCd < 0) this.fireCd = 0;

    this.animate(dt, ctx);
  }

  private fire(ctx: PlayerUpdateContext): void {
    const s = this.stats;
    this.recoil = 1;
    this.model.root.updateMatrixWorld();
    this.model.muzzle.getWorldPosition(_a);
    // Shots run parallel to the rail (-Z) from chest height, converging on the
    // vanishing point on screen as in classic super-scaler shooters.
    _a.set(this.pos.x + 0.25, this.pos.y + CHEST + 0.4, _a.z);
    _dir.set(0, 0, -1);
    const target = ctx.aimAssist?.(_a.x, _a.y, _a.z);
    if (target) _dir.subVectors(target, _a).normalize().lerp(_c.set(0, 0, -1), 0.35).normalize();
    const ways = s.spreadWays;
    const dmg = s.damage * (ways > 1 ? s.spreadDamageMul : 1);
    for (let i = 0; i < ways; i++) {
      const off = ways === 1 ? 0 : (i / (ways - 1) - 0.5) * (ways === 3 ? 0.16 : 0.26);
      _b.copy(_dir).applyAxisAngle(UP, off + (Math.random() - 0.5) * s.jitter);
      _b.y += (Math.random() - 0.5) * s.jitter;
      _b.normalize().multiplyScalar(s.projSpeed);
      ctx.projectiles.spawnPlayer(_a.x, _a.y, _a.z, _b.x, _b.y, _b.z, dmg, ways > 1 ? 0.9 : 1.1, this.boltColor);
    }
    const bc = this.boltColor;
    ctx.particles.emit(_a.x, _a.y, _a.z, 0, 0, -4, 0.07, 1.1, 0.4, ((bc >> 16) & 255) / 255, ((bc >> 8) & 255) / 255, (bc & 255) / 255, ATLAS.SPARK);
    ctx.sfx.laser(ways > 1 ? 1.15 : 1);
  }

  /** Where secondary ordnance launches from: just above the Harrier's shoulder. */
  launchPoint(out: THREE.Vector3): THREE.Vector3 {
    return out.set(this.pos.x, this.pos.y + CHEST + 0.6, this.pos.z - 0.5);
  }

  /** Where the whip lash leaves her hand; held at chest height so the strike band is predictable. */
  whipOrigin(out: THREE.Vector3): THREE.Vector3 {
    this.model.whipHand.getWorldPosition(out);
    out.y = this.pos.y + CHEST + 0.3;
    return out;
  }

  private animate(dt: number, ctx: PlayerUpdateContext): void {
    const m = this.model;
    m.root.position.copy(this.pos);
    // Banking: roll from X velocity, pitch from Y velocity.
    this.dashSpin = Math.max(0, this.dashSpin - dt * 2.8);
    const e = 1 - this.dashSpin;
    const spin = this.dashSpin > 0 ? (1 - Math.pow(1 - e, 2.2)) * Math.PI * 2 : 0;
    this.lean += (this.vel.x - this.lean) * Math.min(1, dt * 9);
    m.root.rotation.z = -this.lean * 0.045 + spin * this.dashSpinDir;
    m.root.rotation.x = this.vel.y * 0.022;
    m.root.rotation.y = -this.lean * 0.022;

    const t = performance.now() * 0.001;
    const grounded = this.pos.y <= GROUND_Y && !this.overWater;
    const ease = (o: THREE.Object3D, x: number, k: number) => {
      o.rotation.x += (x - o.rotation.x) * k;
    };
    if (grounded) {
      // Sprint driven by rail speed: hips drive, knees fold, shoulders counter-rotate.
      this.runPhase += dt * ctx.railSpeed * 0.31;
      const sn = Math.sin(this.runPhase);
      const cs = Math.cos(this.runPhase);
      const k = Math.min(1, dt * 22);
      ease(m.legL, sn * 0.95 + 0.18, k);
      ease(m.legR, -sn * 0.95 + 0.18, k);
      ease(m.shinL, -0.25 - 1.45 * Math.max(0, -cs * 0.75 - sn * 0.4), k);
      ease(m.shinR, -0.25 - 1.45 * Math.max(0, cs * 0.75 + sn * 0.4), k);
      ease(m.footL, -0.1 - Math.max(0, -sn) * 0.5, k);
      ease(m.footR, -0.1 - Math.max(0, sn) * 0.5, k);
      ease(m.armL, -sn * 0.85, k);
      ease(m.foreL, 0.9, k);
      m.body.position.y = Math.abs(cs) * 0.1;
      m.body.rotation.x = -0.2;
      m.chest.rotation.y = sn * 0.16;
      ease(m.head, 0.18, k);
    } else {
      // Airborne: she lies into the flight, legs trailing and fluttering with
      // the jet, tucking to climb and stretching to dive.
      const k = Math.min(1, dt * 7);
      const climb = THREE.MathUtils.clamp(this.vel.y / 11, -1, 1);
      const flutter = Math.sin(t * 7.3) * 0.05;
      ease(m.legL, -0.12 + climb * 0.3 + flutter, k);
      ease(m.legR, 0.22 + climb * 0.45 - flutter, k);
      ease(m.shinL, -0.55 - climb * 0.25 - flutter, k);
      ease(m.shinR, -1.15 - climb * 0.3 + flutter, k);
      ease(m.footL, -0.75, k);
      ease(m.footR, -0.65, k);
      ease(m.armL, -0.55 - climb * 0.25, k);
      ease(m.foreL, 0.55, k);
      m.body.position.y += (Math.sin(t * 3.2) * 0.06 - m.body.position.y) * k;
      m.body.rotation.x += (-0.42 + climb * 0.16 - m.body.rotation.x) * k;
      m.chest.rotation.y += (-this.lean * 0.012 - m.chest.rotation.y) * k;
      ease(m.head, 0.36, k);
    }
    m.head.rotation.y += (-this.lean * 0.035 - m.head.rotation.y) * Math.min(1, dt * 8);
    m.legL.rotation.z = -0.05 - this.lean * 0.012;
    m.legR.rotation.z = 0.05 - this.lean * 0.012;
    // Gun arm kicks with each shot and otherwise holds level against the body's pitch.
    this.recoil = Math.max(0, this.recoil - dt * 11);
    m.armR.rotation.x = -m.body.rotation.x * 0.85 + this.recoil * 0.09;
    // Whip arm: raised forward and swept across the body with the lash.
    const wp = this.whipPose;
    if (wp !== 0) {
      m.armL.rotation.x = 1.35;
      m.foreL.rotation.x = 0.25;
      m.armL.rotation.y = -wp * 0.9;
      m.armL.rotation.z = -0.12 - wp * 0.25;
      m.body.rotation.y = -wp * 0.3;
    } else {
      const k = Math.min(1, dt * 10);
      m.armL.rotation.y += -m.armL.rotation.y * k;
      m.armL.rotation.z += (-0.16 - m.armL.rotation.z) * k;
      m.body.rotation.y += -m.body.rotation.y * k;
    }
    m.material.uniforms.uGlow.value = this.whipDrawn ? 11 : 5;
    // Ponytail and scarf stream behind, lifting with speed and flicking as she moves.
    const lift = grounded ? 0.05 : 0.3;
    for (let i = 0; i < m.hair.length; i++) {
      m.hair[i].rotation.x = (i === 0 ? -0.38 + lift : -0.02) + Math.sin(t * 9 - i * 1.1) * (0.05 + i * 0.012) - this.vel.y * 0.012;
      m.hair[i].rotation.y = Math.sin(t * 6 - i * 0.9) * 0.09 - this.lean * 0.014;
    }
    for (let i = 0; i < m.scarf.length; i++) {
      m.scarf[i].rotation.x = (i === 0 ? 0.12 + lift * 0.5 : 0.03) + Math.sin(t * 11 - i * 1.25) * (0.07 + i * 0.03) - this.vel.y * 0.01;
      m.scarf[i].rotation.y = Math.sin(t * 7 - i * 1.0) * 0.14 - this.lean * 0.017;
    }
    // Thrust flames flicker, lengthen as she climbs or evades, and idle on the ground.
    const thrustLen = (grounded ? 0.4 : 1 + Math.max(0, this.vel.y) * 0.035) + this.dashSpin * 0.9;
    for (const f of m.flames) {
      f.scale.set(1 + this.dashSpin * 0.5, thrustLen * (0.88 + Math.random() * 0.24), 1 + this.dashSpin * 0.5);
      const u = (f.material as THREE.ShaderMaterial).uniforms;
      u.uPower.value = 3.2 + Math.random() * 0.9 + this.dashSpin * 3;
      u.uPhase.value = t * 40;
    }

    // Hit flicker.
    m.root.visible = this.hitInvuln <= 0 || Math.floor(this.hitInvuln * 20) % 2 === 0;

    // Skimming the sea: the jets kick up a wake of spray.
    if (this.overWater && this.pos.y < 2.2) {
      this.sprayAcc += dt;
      const k = 1 - this.pos.y / 2.2;
      while (this.sprayAcc >= 0.025) {
        this.sprayAcc -= 0.025;
        const sx = this.pos.x + (Math.random() - 0.5) * 0.8;
        ctx.particles.emit(sx, 0.1, this.pos.z + 0.6, (Math.random() - 0.5) * 4, 2 + Math.random() * 4 * k, 6 + Math.random() * 6, 0.4, 0.25, 0.8 * k + 0.2, 0.9, 0.95, 1, undefined, 2.5);
      }
    }

    // Jet nacelle exhaust (vector particles).
    this.jetAcc += dt;
    const interval = grounded ? 0.05 : 0.016;
    while (this.jetAcc >= interval) {
      this.jetAcc -= interval;
      for (const n of m.nozzles) {
        n.getWorldPosition(_a);
        const thrust = grounded ? 0.5 : 1;
        ctx.particles.emit(
          _a.x + (Math.random() - 0.5) * 0.1,
          _a.y,
          _a.z + 0.1,
          (Math.random() - 0.5) * 1.5 - this.vel.x * 0.3,
          -3 * thrust - Math.random() * 2,
          6 + Math.random() * 4,
          0.25,
          0.3 * thrust,
          0.8 * thrust,
          0.62,
          0.6,
          0.58,
        );
      }
    }
    m.material.uniforms.uFlash.value = this.invuln > 0 ? 0.3 : 0;
  }

  renderSprites(batch: SpriteBatch, time: number): void {
    if (!this.alive) return;
    if (this.shieldUp) {
      const p = 1 + Math.sin(time * 6) * 0.05;
      batch.push(this.pos.x, this.pos.y + CHEST, this.pos.z + 0.4, ATLAS.RING, 2.6 * p, 2.6 * p, time, 0.2, 0.85, 1, 0.6);
    }
  }
}
