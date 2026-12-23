import * as THREE from 'three';
import { globalUniforms } from './Shaders';
import type { Biome } from './SectorBuilder';

/**
 * Photographed ground and rock (CC0 scans from Poly Haven, packed by
 * tools/fetch-textures.mjs): `_c` is albedo, `_n` packs the normal in RG and
 * roughness in B.
 */
export type SurfaceName = 'sand' | 'grass' | 'moss' | 'dry' | 'ash' | 'strata' | 'crag' | 'mossrock' | 'basalt';
const NAMES: SurfaceName[] = ['sand', 'grass', 'moss', 'dry', 'ash', 'strata', 'crag', 'mossrock', 'basalt'];

interface Surface {
  c: THREE.Texture;
  n: THREE.Texture;
}
const surfaces = {} as Record<SurfaceName, Surface>;

export async function loadSurfaces(anisotropy: number, onProgress: (f: number) => void): Promise<void> {
  const loader = new THREE.TextureLoader();
  let done = 0;
  const load = async (file: string, srgb: boolean) => {
    const t = await loader.loadAsync(`${import.meta.env.BASE_URL}textures/${file}.webp`);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.anisotropy = anisotropy;
    onProgress(++done / (NAMES.length * 2));
    return t;
  };
  await Promise.all(
    NAMES.map(async (name) => {
      const [c, n] = await Promise.all([load(`${name}_c`, true), load(`${name}_n`, false)]);
      surfaces[name] = { c, n };
    }),
  );
}

/** Points the shared terrain and rock-prop uniforms at a biome's surfaces. */
export function applySurfaces(b: Biome): void {
  const g = globalUniforms;
  const flat = surfaces[b.surfaces.flat];
  const rock = surfaces[b.surfaces.rock];
  g.uFlatC.value = flat.c;
  g.uFlatN.value = flat.n;
  g.uRockC.value = rock.c;
  g.uRockN.value = rock.n;
  g.uHue.value = b.surfaces.hue;
}
