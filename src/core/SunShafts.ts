import * as THREE from 'three';
import { FullScreenQuad, Pass } from 'three/examples/jsm/postprocessing/Pass.js';
import { globalUniforms } from '../procgen/Shaders';

const VERT = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

/**
 * Crepuscular rays: the bright sky is masked out at quarter resolution, then
 * smeared away from the sun and added back over the HDR image, so anything
 * passing in front of the sun throws a shaft.
 */
export class SunShafts extends Pass {
  strength = 0.5;
  private readonly target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
  private readonly sun = new THREE.Vector3();
  private readonly blur = new THREE.ShaderMaterial({
    uniforms: { tDiffuse: { value: null }, uSun: { value: new THREE.Vector2() }, uTint: globalUniforms.uSunColor, uAspect: { value: 1 } },
    vertexShader: VERT,
    fragmentShader: /* glsl */ `
      uniform sampler2D tDiffuse;
      uniform vec2 uSun;
      uniform vec3 uTint;
      uniform float uAspect;
      varying vec2 vUv;
      float hash(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
      void main() {
        const int N = 28;
        vec2 step_ = (uSun - vUv) / float(N) * 0.92;
        vec2 p = vUv + step_ * hash(gl_FragCoord.xy);
        float acc = 0.0, w = 1.0, tot = 0.0;
        for (int i = 0; i < N; i++) {
          vec3 c = texture2D(tDiffuse, p).rgb;
          float l = dot(c, vec3(0.3, 0.59, 0.11));
          vec2 d = (p - uSun) * vec2(uAspect, 1.0);
          acc += smoothstep(0.75, 2.4, min(l, 4.0)) * smoothstep(0.6, 0.05, length(d)) * w;
          tot += w;
          w *= 0.955;
          p += step_;
        }
        gl_FragColor = vec4(uTint * acc / tot, 1.0);
      }`,
    depthTest: false,
    depthWrite: false,
  });
  private readonly add = new THREE.ShaderMaterial({
    uniforms: { tDiffuse: { value: this.target.texture }, uK: { value: 0 } },
    vertexShader: VERT,
    fragmentShader: /* glsl */ `
      uniform sampler2D tDiffuse;
      uniform float uK;
      varying vec2 vUv;
      void main() { gl_FragColor = vec4(texture2D(tDiffuse, vUv).rgb * uK, 0.0); }`,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneFactor,
    depthTest: false,
    depthWrite: false,
    transparent: true,
  });
  private readonly blurQuad = new FullScreenQuad(this.blur);
  private readonly addQuad = new FullScreenQuad(this.add);

  constructor(private readonly camera: THREE.PerspectiveCamera) {
    super();
    this.needsSwap = false;
  }

  setSize(w: number, h: number): void {
    this.target.setSize(Math.max(1, w >> 2), Math.max(1, h >> 2));
    this.blur.uniforms.uAspect.value = w / h;
  }

  render(renderer: THREE.WebGLRenderer, _write: THREE.WebGLRenderTarget, read: THREE.WebGLRenderTarget): void {
    const s = this.sun.copy(globalUniforms.uSunDir.value).multiplyScalar(500).add(this.camera.position).project(this.camera);
    // Fade out as the sun leaves the frame.
    const off = Math.max(Math.abs(s.x), Math.abs(s.y));
    const k = this.strength * (s.z < 1 ? 1 - Math.min(1, Math.max(0, (off - 0.9) / 0.6)) : 0);
    if (k < 0.01) return;
    (this.blur.uniforms.uSun.value as THREE.Vector2).set(s.x * 0.5 + 0.5, s.y * 0.5 + 0.5);
    this.blur.uniforms.tDiffuse.value = read.texture;
    renderer.setRenderTarget(this.target);
    this.blurQuad.render(renderer);
    this.add.uniforms.uK.value = k;
    renderer.setRenderTarget(read);
    const auto = renderer.autoClear;
    renderer.autoClear = false;
    this.addQuad.render(renderer);
    renderer.autoClear = auto;
  }
}
