import * as THREE from 'three';

/**
 * Twin depth reticle on the firing line. The far bracket slides onto whatever
 * the aim assist has picked and turns hot, so the player can see what a shot
 * will hit before taking it.
 */
export class Reticle {
  readonly group = new THREE.Group();
  private readonly near: THREE.Mesh;
  private readonly far: THREE.Mesh;
  private readonly mat: THREE.ShaderMaterial[] = [];
  private lock = 0;

  constructor() {
    const make = (size: number, z: number) => {
      const mat = new THREE.ShaderMaterial({
        uniforms: { uLock: { value: 0 }, uAlpha: { value: 0.8 } },
        vertexShader: /* glsl */ `
          varying vec2 vP;
          void main() { vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: /* glsl */ `
          uniform float uLock, uAlpha;
          varying vec2 vP;
          void main() {
            vec2 p = abs(vP) * 2.0;
            float m = max(p.x, p.y);
            float w = fwidth(m) * 1.4;
            // Corner brackets that close up into a tighter frame on lock.
            float gap = mix(0.52, 0.34, uLock);
            float line = smoothstep(0.86 - w, 0.86, m) * smoothstep(0.96 + w, 0.96, m) * step(gap, min(p.x, p.y));
            float dot_ = smoothstep(0.1, 0.05, length(p)) * uLock;
            vec3 c = mix(vec3(1.0, 0.95, 0.85), vec3(1.0, 0.36, 0.14), uLock);
            float a = max(line, dot_) * uAlpha;
            if (a < 0.01) discard;
            gl_FragColor = vec4(c * 1.5, a);
          }`,
        transparent: true,
        depthTest: false,
        depthWrite: false,
      });
      const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
      m.scale.setScalar(size);
      m.position.z = z;
      m.renderOrder = 13;
      m.frustumCulled = false;
      this.mat.push(mat);
      this.group.add(m);
      return m;
    };
    this.near = make(1.5, -24);
    this.far = make(2.6, -52);
    this.group.visible = false;
  }

  update(dt: number, x: number, y: number, target: THREE.Vector3 | null, radius: number): void {
    this.lock += ((target ? 1 : 0) - this.lock) * Math.min(1, dt * 14);
    const k = Math.min(1, dt * 18);
    const fx = target ? target.x : x;
    const fy = target ? target.y : y;
    const fz = target ? target.z + radius : -52;
    this.far.position.x += (fx - this.far.position.x) * k;
    this.far.position.y += (fy - this.far.position.y) * k;
    this.far.position.z += (fz - this.far.position.z) * k;
    const size = target ? Math.min(5, Math.max(2.2, radius * 2.0)) * (0.6 + -fz / 130) : 2.6;
    this.far.scale.setScalar(this.far.scale.x + (size - this.far.scale.x) * k);
    // The near bracket sits between muzzle and target.
    this.near.position.x += (x + (fx - x) * 0.4 - this.near.position.x) * k;
    this.near.position.y += (y + (fy - y) * 0.4 - this.near.position.y) * k;
    this.mat[0].uniforms.uAlpha.value = 0.5;
    this.mat[1].uniforms.uAlpha.value = 0.75;
    for (const m of this.mat) m.uniforms.uLock.value = this.lock;
    this.far.rotation.z = this.lock * Math.PI * 0.25 * (1 - this.lock) * 4;
  }
}
