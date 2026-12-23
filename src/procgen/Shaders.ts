import * as THREE from 'three';

/**
 * Uniforms shared by every procedural material. Mutating `.value` here
 * propagates to all materials without re-binding. Colours are linear
 * (ColorManagement converts the authored sRGB hex values on `.set()`).
 */
export const globalUniforms = {
  uTime: { value: 0 },
  uScroll: { value: 0 },
  /** Aerial haze: fog colour and the sky right at the horizon. */
  uFogColor: { value: new THREE.Color(0xe2b38a) },
  uFogNear: { value: 45 },
  uFogFar: { value: 235 },
  /** Sky zenith and the band just above the haze. */
  uSkyTop: { value: new THREE.Color(0x47689a) },
  uHorizon: { value: new THREE.Color(0xf0b483) },
  /** Terrain: flat ground and exposed rock. */
  uGroundA: { value: new THREE.Color(0x8a7148) },
  uGroundB: { value: new THREE.Color(0xa7835a) },
  /** Primary / secondary accent colours of the current sector. */
  uPalA: { value: new THREE.Color(0xc9372c) },
  uPalB: { value: new THREE.Color(0xe8742c) },
  /** Direction toward the sun disc as drawn in the sky. */
  uSunDir: { value: new THREE.Vector3(0.42, 0.075, -1).normalize() },
  uSunColor: { value: new THREE.Color(0xffd6a0) },
  uSunSize: { value: 0.0009 },
  uSunGlow: { value: 1 },
  uClouds: { value: 0.5 },
  uCloudLit: { value: new THREE.Color(0xffe4c4) },
  uCloudShade: { value: new THREE.Color(0x8b7f92) },
  uRidgeFar: { value: new THREE.Color(0xc8957c) },
  uRidgeNear: { value: new THREE.Color(0x8b6a5e) },
  uStars: { value: 0 },
  uWarp: { value: 0 },
  /** Biome terrain switches: 1 = open sea with islands, else a valley floor. */
  uWater: { value: 0 },
  /** Height of the valley walls (1 = deep canyon). */
  uWall: { value: 1 },
  /** Flagstone checkerboard on the flats (the ruins' paved plain). */
  uChecker: { value: 0 },
  /** Glowing lava cracks (the caldera). */
  uLava: { value: 0 },
  uWaterDeep: { value: new THREE.Color(0x0c3a4a) },
  uWaterShallow: { value: new THREE.Color(0x2a9a96) },
  /** Height of the ridgelines drawn on the horizon. */
  uRidge: { value: 1 },
  /** 0..1: the main island looming ahead on the horizon (sea stage). */
  uIsland: { value: 0 },
  /** Photographed surfaces of the current biome: flats and exposed rock (colour, normal + roughness). */
  uFlatC: { value: null as THREE.Texture | null },
  uFlatN: { value: null as THREE.Texture | null },
  uRockC: { value: null as THREE.Texture | null },
  uRockN: { value: null as THREE.Texture | null },
  /** How much of the scan's own hue survives the biome tint. */
  uHue: { value: 0.6 },
};

/**
 * Terrain height field. On land: a valley with rolling side walls plus ridged
 * sine octaves. At sea: a seabed below the waterline with islands rising out
 * of it away from the flight lane; the drawn surface is clamped to the water.
 * Mirrored exactly in TS by {@link terrainY} so props sit on the ground.
 * Sines (not hashed noise) keep the CPU and GPU results identical.
 */
export const TERRAIN_GLSL = /* glsl */ `
uniform float uWater;
uniform float uWall;
float ridgeH(float x, float zs) {
  float r1 = 1.0 - abs(sin(zs * 0.11 + x * 0.13) * cos(zs * 0.07 - x * 0.09 + 1.3));
  float r2 = 1.0 - abs(sin(zs * 0.23 - x * 0.19 + 2.1) * cos(zs * 0.17 + x * 0.21));
  return r1 * r1 * 0.65 + r2 * r2 * 0.35;
}
/** Raw height: below zero is under water at sea. */
float rawH(float x, float zs) {
  if (uWater > 0.5) {
    float a = sin(zs * 0.027 + x * 0.061) * cos(zs * 0.019 - x * 0.047 + 0.7);
    float b = sin(zs * 0.041 - x * 0.033 + 2.3) * cos(zs * 0.013 + x * 0.071);
    float lane = smoothstep(13.0, 34.0, abs(x));
    float k = clamp((max(a, b) - 0.6) / 0.4, 0.0, 1.0);
    float bump = k * k * (3.0 - 2.0 * k);
    return -3.0 + lane * bump * (11.0 + 7.0 * ridgeH(x, zs));
  }
  float side = smoothstep(14.0, 58.0, abs(x));
  float roll = 0.5 + 0.5 * sin(zs * 0.045 + x * 0.07) * cos(zs * 0.021 - x * 0.05);
  return uWall * (side * side * (8.0 + 18.0 * side) * (0.45 + 0.55 * roll) + side * ridgeH(x, zs) * 10.0) + side * 1.2;
}
float terrainH(float x, float zs) {
  float h = rawH(x, zs);
  return uWater > 0.5 ? max(h, 0.0) : h;
}
`;

const NOISE_GLSL = /* glsl */ `
float nhash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(nhash(i), nhash(i + vec2(1, 0)), f.x), mix(nhash(i + vec2(0, 1)), nhash(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 5; i++) { v += a * vnoise(p); p = p * 2.03 + 1.7; a *= 0.5; }
  return v / 0.97;
}
`;

/** Uniforms every creature and character material shares (see Sculpts.ts). */
export interface SurfaceUniforms {
  /** Hit flash, 0..1. */
  uFlash: { value: number };
  /** Fresnel edge-light colour and strength. */
  uEdge: { value: THREE.Color };
  uRim: { value: number };
}

/** Aerial haze that warms and brightens toward the sun, for every lit material in the scene. */
export function installAtmosphere(): void {
  THREE.ShaderChunk.fog_fragment = /* glsl */ `
#ifdef USE_FOG
  float fogFactor = smoothstep(fogNear, fogFar, vFogDepth);
  fogFactor *= 0.92 + 0.08 * fogFactor;
  vec3 hazeCol = fogColor;
  #if defined(STANDARD) && NUM_DIR_LIGHTS > 0
    float toSun = saturate(dot(-normalize(vViewPosition), directionalLights[0].direction));
    hazeCol += directionalLights[0].color * (pow(toSun, 8.0) * 0.1 + pow(toSun, 48.0) * 0.12);
  #endif
  gl_FragColor.rgb = mix(gl_FragColor.rgb, hazeCol, fogFactor);
#endif`;
}

// ---------------------------------------------------------------------------
// Terrain and sea. MeshStandardMaterial with the vertex stage displaced by the
// height field (smooth analytic normals, planetary curvature, a rolling swell
// at sea). Land blends two photographed surfaces, tinted per biome: the flats
// (sampled at two scales so it never visibly tiles) and triplanar rock on the
// slopes, both with their own normal and roughness detail.
// ---------------------------------------------------------------------------
export function createGroundMaterial(): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0, envMapIntensity: 0.75 });
  const g = globalUniforms;
  const u = {
    uCurve: { value: 0.0012 },
    uScroll: g.uScroll,
    uTime: g.uTime,
    uGroundA: g.uGroundA,
    uGroundB: g.uGroundB,
    uWater: g.uWater,
    uWall: g.uWall,
    uChecker: g.uChecker,
    uLava: g.uLava,
    uWaterDeep: g.uWaterDeep,
    uWaterShallow: g.uWaterShallow,
    uFlatC: g.uFlatC,
    uFlatN: g.uFlatN,
    uRockC: g.uRockC,
    uRockN: g.uRockN,
    uHue: g.uHue,
    uSunDir: g.uSunDir,
    uSunColor: g.uSunColor,
  };
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader
      .replace(
        '#include <common>',
        `#include <common>\nuniform float uCurve;\nuniform float uScroll;\nuniform float uTime;\nvarying vec4 vGround;\nvarying float vRawH;\nvarying float vCrest;\n${TERRAIN_GLSL}
        float swell(vec2 p) {
          return sin(p.y * 0.21 + p.x * 0.05 + uTime * 1.1) * 0.22 + sin(p.x * 0.17 - p.y * 0.11 + uTime * 0.8) * 0.16 + sin(p.y * 0.43 - p.x * 0.29 - uTime * 1.6) * 0.09;
        }`,
      )
      .replace(
        '#include <beginnormal_vertex>',
        `vec3 gW = (modelMatrix * vec4(position, 1.0)).xyz;
        float gZs = gW.z - uScroll;
        vRawH = rawH(gW.x, gZs);
        float gH = terrainH(gW.x, gZs);
        float ge = 0.6;
        float ghx = (terrainH(gW.x + ge, gZs) - terrainH(gW.x - ge, gZs)) / (2.0 * ge);
        float ghz = (terrainH(gW.x, gZs + ge) - terrainH(gW.x, gZs - ge)) / (2.0 * ge);
        vCrest = 0.0;
        if (uWater > 0.5) {
          float open = smoothstep(0.0, -0.9, vRawH);
          vec2 sp = vec2(gW.x, gZs);
          vCrest = swell(sp) * open;
          gH += vCrest;
          ghx += (swell(sp + vec2(ge, 0.0)) - swell(sp - vec2(ge, 0.0))) / (2.0 * ge) * open;
          ghz += (swell(sp + vec2(0.0, ge)) - swell(sp - vec2(0.0, ge))) / (2.0 * ge) * open;
        }
        float gD = max(0.0, -gW.z - 30.0);
        ghz += 2.0 * gD * uCurve;
        vec3 objectNormal = normalize(vec3(-ghx, 1.0, -ghz));
        vGround = vec4(gW.x, gH, gZs, 1.0 - objectNormal.y);`,
      )
      .replace('#include <begin_vertex>', 'vec3 transformed = vec3(position);\ntransformed.y += gH - gD * gD * uCurve;');
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform vec3 uGroundA, uGroundB, uWaterDeep, uWaterShallow, uSunDir, uSunColor;
        uniform float uWater, uChecker, uLava, uTime, uHue;
        uniform sampler2D uFlatC, uFlatN, uRockC, uRockN;
        varying vec4 vGround;
        varying float vRawH;
        varying float vCrest;
        ${NOISE_GLSL}
        // A scan recoloured to the biome: its own mean divided out, some hue kept.
        vec3 tintScan(sampler2D t, vec3 c, vec3 tint) {
          vec3 m = max(textureLod(t, vec2(0.5), 12.0).rgb, vec3(0.02));
          float lum = dot(c, vec3(0.3, 0.59, 0.11)) / dot(m, vec3(0.3, 0.59, 0.11));
          return tint * mix(vec3(lum), c / m, uHue);
        }
        vec2 oct(vec4 t) { return t.xy * 2.0 - 1.0; }
        // Wave slope: directional ripples broken up by drifting noise.
        vec2 waves(vec2 p) {
          vec2 w = vec2(0.0);
          float a = 0.5, f = 0.9;
          vec2 d = vec2(0.35, 1.0);
          for (int i = 0; i < 5; i++) {
            d = mat2(0.76, 0.65, -0.65, 0.76) * d;
            float ph = dot(p, d) * f + uTime * (1.0 + 0.5 * float(i)) + vnoise(p * f * 0.4 + float(i) * 7.0) * 5.0;
            w += d * cos(ph) * a;
            a *= 0.62; f *= 1.75;
          }
          return w;
        }`,
      )
      .replace(
        'vec4 diffuseColor = vec4( diffuse, opacity );',
        `vec2 gp = vGround.xz;
        float gh = vGround.y;
        float slope = vGround.w;
        float n1 = fbm(gp * 0.035);
        float n2 = vnoise(gp * 0.45);
        float n3 = vnoise(gp * 0.12 + 40.0);
        float gDist = length(vViewPosition);
        float rockK = smoothstep(0.1, 0.32, slope + (n1 - 0.5) * 0.22);
        vec3 pertW = vec3(0.0);
        float gRough = 0.95;
        // --- Flats: two rotated scales of the same scan, mixed by drifting noise.
        vec2 uvA = gp / 5.5, uvB = mat2(0.8, 0.6, -0.6, 0.8) * gp / 13.0;
        float mixK = smoothstep(0.35, 0.65, n3);
        vec3 flatC = mix(texture2D(uFlatC, uvA).rgb, texture2D(uFlatC, uvB).rgb, mixK);
        vec4 fnA = texture2D(uFlatN, uvA), fnB = texture2D(uFlatN, uvB);
        vec2 fn = mix(oct(fnA), oct(fnB) * mat2(0.8, 0.6, -0.6, 0.8), mixK);
        vec3 land = tintScan(uFlatC, flatC, uGroundA) * (0.72 + 0.5 * n1) * (0.92 + 0.16 * n2);
        pertW = vec3(fn.x, 0.0, -fn.y) * 0.9;
        gRough = max(mix(fnA.b, fnB.b, mixK), 0.62);
        // The ancient plain: great flagstones, alternately pale and worn dark.
        if (uChecker > 0.0) {
          vec2 tile = gp / 4.0;
          vec2 tid = floor(tile);
          float chk = mod(tid.x + tid.y, 2.0);
          vec2 ft = fract(tile) - 0.5;
          float edge = max(abs(ft.x), abs(ft.y));
          float grout = smoothstep(0.465, 0.49, edge + (n2 - 0.5) * 0.02);
          float tone = nhash(tid);
          vec3 stone = tintScan(uFlatC, texture2D(uFlatC, gp / 9.0 + tone).rgb, uGroundA) * (0.86 + 0.28 * tone);
          stone *= mix(1.22, 0.5, chk);
          stone = mix(stone, uGroundA * vec3(0.22, 0.24, 0.15), grout);
          float wear = smoothstep(17.0, 9.0, abs(gp.x) + n1 * 9.0) * smoothstep(0.985, 0.93, nhash(tid + 3.3));
          land = mix(land, stone, uChecker * wear);
          vec2 bev = smoothstep(vec2(0.43), vec2(0.49), abs(ft)) * sign(ft);
          pertW = mix(pertW, vec3(bev.x, 0.0, bev.y) * 0.9 + pertW * 0.35 + vec3(tone - 0.5, 0.0, nhash(tid + 9.0) - 0.5) * 0.06, uChecker * wear);
          gRough = mix(gRough, 0.42 + 0.3 * n2 + grout * 0.4, uChecker * wear);
        }
        // --- Rock on the slopes, projected from the sides and above.
        if (rockK > 0.01) {
          vec3 gn = normalize(vNormal);
          vec3 wn = abs(inverseTransformDirection(gn, viewMatrix));
          wn = pow(wn, vec3(3.0)); wn /= wn.x + wn.y + wn.z;
          vec2 ux = vec2(vGround.z, gh) / 11.0, uy = gp / 11.0, uz = vec2(gp.x, gh) / 11.0;
          vec3 rc = texture2D(uRockC, ux).rgb * wn.x + texture2D(uRockC, uy).rgb * wn.y + texture2D(uRockC, uz).rgb * wn.z;
          vec4 rx = texture2D(uRockN, ux), ry = texture2D(uRockN, uy), rz = texture2D(uRockN, uz);
          vec3 rock = tintScan(uRockC, rc, uGroundB) * (0.7 + 0.55 * n1);
          // Beds of slightly different stone, and streaks washed down the face.
          float bed = vnoise(vec2(gh * 0.9 + n1 * 4.0, 3.0));
          rock *= 0.82 + 0.4 * bed;
          rock *= 0.85 + 0.25 * vnoise(vec2((gp.x + gp.y) * 0.9, gh * 0.12));
          vec3 rp = vec3(0.0, oct(rx).y, oct(rx).x) * wn.x + vec3(oct(ry).x, 0.0, -oct(ry).y) * wn.y + vec3(oct(rz).x, oct(rz).y, 0.0) * wn.z;
          land = mix(land, rock, rockK);
          pertW = mix(pertW, rp * 1.25, rockK);
          gRough = mix(gRough, rx.b * wn.x + ry.b * wn.y + rz.b * wn.z, rockK);
        }
        // Lava seams between cooled basalt plates.
        float gLava = 0.0;
        if (uLava > 0.0) {
          vec2 lp = gp + (vec2(vnoise(gp * 0.7), vnoise(gp * 0.7 + 30.0)) - 0.5) * 1.6;
          float seam = abs(vnoise(lp * 0.16) - 0.5) + abs(vnoise(lp * 0.41 + 9.0) - 0.5) * 0.35;
          float flow = 0.65 + 0.35 * sin(uTime * 1.4 + vnoise(gp * 0.5 - vec2(0.0, uTime * 0.3)) * 9.0);
          float hot = smoothstep(0.05, 0.0, seam);
          gLava = hot * flow * uLava;
          land = mix(land, vec3(0.02, 0.012, 0.01), smoothstep(0.13, 0.03, seam) * uLava);
          pertW += vec3(dFdx(seam), 0.0, dFdy(seam)) * smoothstep(0.16, 0.05, seam) * 3.0;
        }
        // --- Sea: clear shallows over the island shelves, surf, streaks of foam.
        float gWaterK = 0.0;
        vec3 gScatter = vec3(0.0);
        vec2 gWave = vec2(0.0);
        if (uWater > 0.5) {
          gWaterK = smoothstep(0.05, -0.12, vRawH);
          float shelf = smoothstep(-0.2, -2.7, vRawH);
          vec3 water = mix(uWaterShallow, uWaterDeep, shelf);
          gWave = waves(gp) * smoothstep(150.0, 12.0, gDist);
          // Foam: lacy cells carried on the crests, and surf rolling up the beach.
          float lace = 1.0 - smoothstep(0.0, 0.16, abs(vnoise(gp * 0.8 + gWave * 0.35 + uTime * 0.12) - 0.5));
          lace *= 1.0 - smoothstep(0.0, 0.3, abs(vnoise(gp * 1.9 - uTime * 0.2) - 0.5));
          float crest = smoothstep(0.12, 0.42, vCrest + (n2 - 0.5) * 0.35) * lace;
          float roll = sin(vRawH * 5.0 + uTime * 1.6 + n2 * 3.0) * 0.5 + 0.5;
          float surf = smoothstep(-1.15, -0.05, vRawH) * mix(lace, 1.0, smoothstep(-0.35, 0.0, vRawH)) * (0.35 + 0.65 * roll);
          float foam = clamp(crest * 0.75 + surf, 0.0, 1.0);
          water = mix(water, vec3(0.86, 0.92, 0.92), foam);
          gScatter = mix(uWaterShallow, uWaterDeep, shelf * 0.8) * (0.16 + 0.55 * smoothstep(-0.15, 0.45, vCrest)) * (1.0 - foam) * gWaterK;
          land = mix(land, land * vec3(0.5, 0.46, 0.42), smoothstep(1.0, 0.1, vRawH));
          vec3 turf = vec3(0.13, 0.2, 0.05) * (0.7 + 0.7 * n2);
          land = mix(land, turf * (0.6 + 0.8 * dot(flatC, vec3(0.33)) / 0.3), smoothstep(1.8, 3.4, vRawH + n1 * 1.5) * (1.0 - rockK));
          gRough = mix(gRough, 0.3, smoothstep(0.9, 0.1, vRawH));
          land = mix(land, water, gWaterK);
          gRough = mix(gRough, mix(0.09, 0.7, foam), gWaterK);
          pertW *= 1.0 - gWaterK;
        }
        vec4 diffuseColor = vec4(land, opacity);`,
      )
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(gRough, 0.05, 1.0);')
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        {
          float detail = smoothstep(130.0, 20.0, gDist);
          vec3 p = pertW * detail;
          p -= vec3(gWave.x, 0.0, gWave.y) * 0.2 * gWaterK;
          normal = normalize(normal + (viewMatrix * vec4(p, 0.0)).xyz);
        }`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        totalEmissiveRadiance += mix(vec3(2.2, 0.28, 0.03), vec3(6.0, 2.6, 0.6), gLava) * gLava + gScatter * uSunColor * 0.6;`,
      );
  };
  return mat;
}

// ---------------------------------------------------------------------------
// Sky dome: zenith-to-horizon gradient, sun disc and glow, lit cumulus with
// cheap self-shadowing, two ridgelines with aerial perspective, horizon haze,
// optional stars, and the warp streaks.
// ---------------------------------------------------------------------------
export function createSkyMaterial(): THREE.ShaderMaterial {
  const g = globalUniforms;
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: g.uTime,
      uScroll: g.uScroll,
      uSkyTop: g.uSkyTop,
      uHorizon: g.uHorizon,
      uFogColor: g.uFogColor,
      uSunDir: g.uSunDir,
      uSunColor: g.uSunColor,
      uSunSize: g.uSunSize,
      uSunGlow: g.uSunGlow,
      uClouds: g.uClouds,
      uCloudLit: g.uCloudLit,
      uCloudShade: g.uCloudShade,
      uRidgeFar: g.uRidgeFar,
      uRidgeNear: g.uRidgeNear,
      uStars: g.uStars,
      uWarp: g.uWarp,
      uRidge: g.uRidge,
      uIsland: g.uIsland,
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = position;
        vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        gl_Position = p.xyww;
      }`,
    fragmentShader: /* glsl */ `
      uniform float uTime, uScroll, uSunSize, uSunGlow, uClouds, uStars, uWarp, uRidge, uIsland;
      uniform vec3 uSkyTop, uHorizon, uFogColor, uSunDir, uSunColor, uCloudLit, uCloudShade, uRidgeFar, uRidgeNear;
      varying vec3 vDir;
      ${NOISE_GLSL}
      void main() {
        vec3 d = normalize(vDir);
        float h = d.y;
        float az = atan(d.x, -d.z);
        vec3 col = mix(uHorizon, uSkyTop, pow(clamp(h, 0.0, 1.0), 0.45));

        if (uStars > 0.0) {
          vec2 sp = vec2(az * 160.0, h * 160.0);
          float r = nhash(floor(sp));
          float st = step(0.985, r) * smoothstep(0.12, 0.0, length(fract(sp) - 0.5)) * smoothstep(0.08, 0.4, h);
          col += st * uStars * (0.6 + 0.4 * sin(uTime * 2.0 + r * 40.0));
        }

        vec3 sd = normalize(uSunDir);
        float s = max(dot(d, sd), 0.0);
        col += uSunColor * (pow(s, 4.0) * 0.14 + pow(s, 40.0) * 0.45 + pow(s, 400.0) * 1.2) * uSunGlow;
        float disc = smoothstep(1.0 - uSunSize, 1.0 - uSunSize * 0.55, s) * step(1e-6, uSunSize);

        float cover = 0.0;
        if (uClouds > 0.0 && h > 0.0) {
          // Domain-warped cumulus on a flat deck, lit by marching a little toward the sun.
          vec2 cp = d.xz / (h + 0.075) * 0.85 + vec2(uTime * 0.004, -uScroll * 0.0011);
          vec2 warp = vec2(vnoise(cp * 1.7 + 3.0), vnoise(cp * 1.7 + 17.0)) - 0.5;
          vec2 q = cp + warp * 0.3;
          float puff = 1.0 - abs(vnoise(q * 4.0) * 2.0 - 1.0);
          float c = fbm(q) * 0.78 + puff * 0.12 + (1.0 - abs(vnoise(q * 9.0 + 5.0) * 2.0 - 1.0)) * 0.08;
          float cov = 1.0 - uClouds * 0.92;
          float dens = smoothstep(cov, cov + 0.2, c);
          vec2 sdir = normalize(sd.xz + 1e-4) * vec2(1.0, 1.0);
          float occ = 0.0;
          for (int i = 1; i <= 3; i++) occ += smoothstep(cov, cov + 0.3, fbm(q + sdir * 0.11 * float(i)));
          float lit = exp(-occ * 0.75);
          float body = smoothstep(cov + 0.05, cov + 0.4, c);
          vec3 cc = mix(uCloudShade, uCloudLit, clamp(lit * 1.25 - body * 0.35 + 0.1, 0.0, 1.0));
          // Silver lining: thin edges near the sun blaze.
          cc += uSunColor * (pow(s, 10.0) * 0.9 + pow(s, 90.0) * 1.6) * (1.0 - body) * uSunGlow;
          cover = dens * smoothstep(0.0, 0.12, h);
          col = mix(col, cc, cover);
        }
        col = mix(col, uSunColor * (1.6 + 5.4 * min(uSunGlow, 1.0)), disc * (1.0 - cover * 0.94));

        // Two ridgelines; the far one sinks further into the haze.
        float r1 = (0.01 + pow(fbm(vec2(az * 2.6, 1.3)), 1.6) * 0.11) * uRidge;
        float r2 = (0.003 + pow(fbm(vec2(az * 4.4 + 7.0, 4.1)), 1.8) * 0.07) * uRidge;
        // The main island: a volcanic massif dead ahead that grows as it nears.
        if (uIsland > 0.0) {
          float ia = abs(az - 0.12) / (0.22 + 0.2 * uIsland);
          float massif = pow(max(0.0, 1.0 - ia), 1.4) * (0.75 + 0.25 * fbm(vec2(az * 30.0, 2.0)));
          r1 = max(r1, massif * (0.03 + 0.07 * uIsland));
        }
        col = mix(col, uRidgeFar, smoothstep(r1, r1 - 0.0015, h));
        col = mix(col, uRidgeNear, smoothstep(r2, r2 - 0.0015, h));

        col = mix(col, uFogColor, exp(-abs(h) * 16.0) * 0.8);
        if (h < 0.0) col = mix(col, uFogColor, smoothstep(0.0, -0.08, h));

        if (uWarp > 0.01) {
          vec2 sp = vec2(az * 60.0, h * 4.0);
          col = mix(col, vec3(2.5), step(0.985, nhash(floor(sp))) * uWarp);
        }
        gl_FragColor = vec4(col, 1.0);
      }`,
    side: THREE.BackSide,
    depthWrite: false,
  });
}

// ---------------------------------------------------------------------------
// Instanced billboard sprite shader sampling the baked atlas.
// Per-instance: aPos (xyz), aParams (cell, sizeX, sizeY, rotation), aColor (rgba).
// Tintable cells decode rgb = mix(tint, white, tex.r) * tex.g; the explosion
// flipbook cells are baked in full colour (sRGB). Output is premultiplied so a
// single blend mode covers both: hot cells add light (bloom picks up their
// white cores), smoke cells cover what is behind them.
// ---------------------------------------------------------------------------
export function createSpriteMaterial(atlas: THREE.Texture, cols: number, fullColorStart: number, fullColorEnd: number): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uAtlas: { value: atlas },
      uCols: { value: cols },
      uFull: { value: new THREE.Vector2(fullColorStart, fullColorEnd) },
      uFogColor: globalUniforms.uFogColor,
      uFogNear: globalUniforms.uFogNear,
      uFogFar: globalUniforms.uFogFar,
    },
    vertexShader: /* glsl */ `
      attribute vec3 aPos;
      attribute vec4 aParams;
      attribute vec4 aColor;
      uniform float uCols;
      uniform vec2 uFull;
      uniform float uFogNear;
      uniform float uFogFar;
      varying vec2 vUv;
      varying vec4 vColor;
      varying float vFull;
      varying float vFog;
      varying float vHot;
      void main() {
        vec4 center = modelViewMatrix * vec4(aPos, 1.0);
        float c = cos(aParams.w), s = sin(aParams.w);
        vec2 q = position.xy * aParams.yz;
        center.xy += vec2(c * q.x - s * q.y, s * q.x + c * q.y);
        gl_Position = projectionMatrix * center;
        float cell = aParams.x;
        float col = mod(cell, uCols);
        float row = floor(cell / uCols);
        vUv = vec2((col + uv.x) / uCols, 1.0 - (row + 1.0 - uv.y) / uCols);
        vFull = step(uFull.x - 0.5, cell) * step(cell, uFull.y + 0.5);
        // Projectiles, sparks, mines and rings glow; smoke puffs (15) and the
        // distant enemy silhouette (13) do not.
        vHot = (cell < 3.5 || abs(cell - 12.0) < 0.5 || abs(cell - 14.0) < 0.5) ? 1.0 : 0.0;
        vFog = smoothstep(uFogNear, uFogFar, -center.z);
        // Authored tints are sRGB; values above 1 are deliberate HDR boosts.
        vColor = vec4(pow(max(aColor.rgb, vec3(0.0)), vec3(2.2)), aColor.a);
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uAtlas;
      uniform vec3 uFogColor;
      varying vec2 vUv;
      varying vec4 vColor;
      varying float vFull;
      varying float vFog;
      varying float vHot;
      void main() {
        vec4 t = texture2D(uAtlas, vUv);
        float a = t.a * vColor.a;
        if (a < 0.004) discard;
        vec3 tinted = mix(vColor.rgb, vec3(1.0), t.r) * t.g;
        vec3 full = pow(t.rgb, vec3(2.2));
        float fireLum = dot(full, vec3(0.3, 0.55, 0.15));
        vec3 rgb = mix(tinted * (1.0 + vHot * 2.5 * t.r), full * (1.0 + 3.0 * smoothstep(0.45, 0.95, fireLum)), vFull);
        rgb = mix(rgb, uFogColor, vFog * 0.85);
        // Coverage weight: 0 = purely additive glow, 1 = normal alpha blend.
        float cover = mix(mix(1.0, 0.25, vHot), mix(1.0, 0.35, smoothstep(0.5, 0.9, fireLum)), vFull);
        gl_FragColor = vec4(rgb * a, a * cover);
      }`,
    transparent: true,
    depthWrite: false,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
  });
}

/** Soft ambient-occlusion contact blob under the Harrier (the sun casts the real shadow). */
export function createBlobShadowMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uOpacity: { value: 0.2 } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float uOpacity;
      varying vec2 vUv;
      void main() {
        float d = length(vUv - 0.5) * 2.0;
        gl_FragColor = vec4(0.0, 0.0, 0.0, smoothstep(1.0, 0.1, d) * uOpacity);
      }`,
    transparent: true,
    depthWrite: false,
  });
}

// ---------------------------------------------------------------------------
// Final display-space pass (after tone mapping): warp blur, film grade
// (split tone, lift/gain, saturation, contrast), vignette, chromatic fringe,
// grain and the damage tint.
// ---------------------------------------------------------------------------
export interface GradeSettings {
  lift: [number, number, number];
  gain: [number, number, number];
  shadowTint: [number, number, number];
  highTint: [number, number, number];
  saturation: number;
  contrast: number;
}

export const GRADE_SHADER = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uRes: { value: new THREE.Vector2(1, 1) },
    uTime: globalUniforms.uTime,
    uDamage: { value: 0 },
    uWarp: globalUniforms.uWarp,
    uLift: { value: new THREE.Vector3(0.035, 0.03, 0.045) },
    uGain: { value: new THREE.Vector3(1.04, 1.0, 0.95) },
    uShadowTint: { value: new THREE.Vector3(-0.01, 0.0, 0.025) },
    uHighTint: { value: new THREE.Vector3(0.03, 0.015, -0.01) },
    uSat: { value: 0.96 },
    uContrast: { value: 1.07 },
    uVig: { value: 0.36 },
    uGrain: { value: 0.03 },
    uCA: { value: 0.0016 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform vec2 uRes;
    uniform float uTime, uDamage, uWarp, uSat, uContrast, uVig, uGrain, uCA;
    uniform vec3 uLift, uGain, uShadowTint, uHighTint;
    varying vec2 vUv;
    // sin()-free hash: large sin() arguments lose precision on mobile GPUs and band into flickering stripes.
    float ghash(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
    void main() {
      vec2 uv = vUv;
      vec2 c = uv - 0.5;
      vec3 col = vec3(texture2D(tDiffuse, uv - c * uCA).r, texture2D(tDiffuse, uv).g, texture2D(tDiffuse, uv + c * uCA).b);
      if (uWarp > 0.01) {
        vec3 acc = col;
        for (int i = 1; i <= 4; i++) acc += texture2D(tDiffuse, uv - c * 0.025 * float(i) * uWarp).rgb;
        col = mix(col, acc / 5.0, uWarp) + uWarp * 0.1;
      }
      float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col += uShadowTint * (1.0 - smoothstep(0.0, 0.5, l)) + uHighTint * smoothstep(0.45, 1.0, l);
      col = col * uGain + uLift * (1.0 - col);
      l = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(l), col, uSat);
      col = (col - 0.45) * uContrast + 0.45;
      float v = smoothstep(0.9, 0.25, length(c * vec2(1.0, 0.78)));
      col *= mix(1.0 - uVig, 1.0, v);
      col = mix(col, vec3(0.9, 0.12, 0.08), uDamage * (1.0 - v) * 0.85);
      col += (ghash(floor(uv * uRes) + floor(fract(uTime * 7.3) * 97.0) * 17.0) - 0.5) * uGrain;
      gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
    }`,
};

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

function ridgeH(x: number, zs: number): number {
  const r1 = 1 - Math.abs(Math.sin(zs * 0.11 + x * 0.13) * Math.cos(zs * 0.07 - x * 0.09 + 1.3));
  const r2 = 1 - Math.abs(Math.sin(zs * 0.23 - x * 0.19 + 2.1) * Math.cos(zs * 0.17 + x * 0.21));
  return r1 * r1 * 0.65 + r2 * r2 * 0.35;
}

/** CPU mirror of the terrain vertex stage (height field + curvature) so props sit on the ground. */
export function terrainY(x: number, z: number, scroll: number, curve = 0.0012): number {
  const zs = z - scroll;
  const d = Math.max(0, -z - 30);
  const g = globalUniforms;
  let h: number;
  if (g.uWater.value > 0.5) {
    const a = Math.sin(zs * 0.027 + x * 0.061) * Math.cos(zs * 0.019 - x * 0.047 + 0.7);
    const b = Math.sin(zs * 0.041 - x * 0.033 + 2.3) * Math.cos(zs * 0.013 + x * 0.071);
    const lane = smoothstep(13, 34, Math.abs(x));
    const k = Math.min(1, Math.max(0, (Math.max(a, b) - 0.6) / 0.4));
    const bump = k * k * (3 - 2 * k);
    h = Math.max(0, -3 + lane * bump * (11 + 7 * ridgeH(x, zs)));
  } else {
    const side = smoothstep(14, 58, Math.abs(x));
    const roll = 0.5 + 0.5 * Math.sin(zs * 0.045 + x * 0.07) * Math.cos(zs * 0.021 - x * 0.05);
    h = g.uWall.value * (side * side * (8 + 18 * side) * (0.45 + 0.55 * roll) + side * ridgeH(x, zs) * 10) + side * 1.2;
  }
  return h - d * d * curve;
}
