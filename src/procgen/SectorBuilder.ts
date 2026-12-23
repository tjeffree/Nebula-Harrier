import type { CoverLayer } from './GroundCover';
import type { GradeSettings } from './Shaders';
import type { SurfaceName } from './Textures';

/** Deterministic PRNG (mulberry32). */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const SECTOR_COUNT = 5;
export const SECTOR_DURATION = 90;

/**
 * Difficulty scalar:  D(t, S) = S^1.4 · (1 + t/60) + Σ Ω_k
 */
export function difficulty(t: number, sector: number, omegaSum: number): number {
  return Math.pow(sector, 1.4) * (1 + t / 60) + omegaSum;
}

/** Director points each beast costs. */
export const ENEMY_COST = { flock: 1, leaper: 1, stalk: 3, serpent: 5, mammoth: 8 } as const;
export type BeastKind = keyof typeof ENEMY_COST;

// ---------------------------------------------------------------------------
// Elite modifiers (Ω) and sector nodes
// ---------------------------------------------------------------------------
export type ModifierId = 'ARMORED' | 'VOLATILE' | 'OVERCLOCKED' | 'SWARMING' | 'SHROUDED';

export interface EliteModifier {
  id: ModifierId;
  name: string;
  omega: number;
  desc: string;
}

export const ELITE_MODIFIERS: Record<ModifierId, EliteModifier> = {
  ARMORED: { id: 'ARMORED', name: 'Thick-Hided', omega: 1.5, desc: 'Beast health ×1.5' },
  VOLATILE: { id: 'VOLATILE', name: 'Venomous', omega: 2.0, desc: 'Slain beasts burst into venom spines' },
  OVERCLOCKED: { id: 'OVERCLOCKED', name: 'Frenzied', omega: 1.2, desc: 'Hostile fire +30% speed, +20% rate' },
  SWARMING: { id: 'SWARMING', name: 'Swarming', omega: 1.0, desc: 'Flocks +2' },
  SHROUDED: { id: 'SHROUDED', name: 'Fogbound', omega: 0.8, desc: 'Visibility reduced' },
};

export interface ModifierEffects {
  hpMul: number;
  bulletSpeedMul: number;
  fireRateMul: number;
  volatile: boolean;
  swarmBonus: number;
  fogMul: number;
  /** Story mode: gentle beasts, and defeats burst into stars. */
  story: boolean;
}

/** Story-mode tuning, gathered in one place. */
export const STORY = {
  /** Seconds per sector before its apex beast. */
  duration: 60,
  railMul: 0.8,
  hpMul: 0.6,
  bossHpMul: 0.3,
  bulletSpeedMul: 0.6,
  fireRateMul: 0.4,
  /** How far difficulty climbs per sector, relative to a normal run. */
  sectorScale: 0.3,
  /** Share of chronocores earned. */
  rewardMul: 0.25,
} as const;

export function resolveModifiers(mods: readonly ModifierId[], story = false): ModifierEffects {
  const e: ModifierEffects = { hpMul: 1, bulletSpeedMul: 1, fireRateMul: 1, volatile: false, swarmBonus: 0, fogMul: 1, story };
  if (story) {
    // Elite modifiers never apply: every route is a calm one.
    e.hpMul = STORY.hpMul;
    e.bulletSpeedMul = STORY.bulletSpeedMul;
    e.fireRateMul = STORY.fireRateMul;
    return e;
  }
  for (const m of mods) {
    if (m === 'ARMORED') e.hpMul *= 1.5;
    if (m === 'VOLATILE') e.volatile = true;
    if (m === 'OVERCLOCKED') {
      e.bulletSpeedMul *= 1.3;
      e.fireRateMul *= 1.2;
    }
    if (m === 'SWARMING') e.swarmBonus += 2;
    if (m === 'SHROUDED') e.fogMul *= 0.55;
  }
  return e;
}

export interface SectorPalette {
  name: string;
  /** Node swatch colour. */
  a: number;
  /** Secondary accent. */
  b: number;
  /** Sky zenith. */
  skyTop: number;
  /** Sky band just above the haze. */
  horizon: number;
  /** Horizon haze, used for fog. */
  haze: number;
  sun: number;
  /** Direction toward the sun disc in the sky; the light sits a little higher. */
  sunDir: [number, number, number];
  sunSize: number;
  sunGlow: number;
  sunIntensity: number;
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  /** Cloud coverage 0..1. */
  clouds: number;
  cloudLit: number;
  cloudShade: number;
  ridgeFar: number;
  ridgeNear: number;
  stars: number;
  exposure: number;
  fogNear: number;
  fogFar: number;
  bloom: number;
  grade: GradeSettings;
}

/** Five times of day and weather: lighting is independent of the biome underneath. */
export const PALETTES: SectorPalette[] = [
  {
    name: 'Golden Hour',
    a: 0xc9372c,
    b: 0xe8742c,
    skyTop: 0x47689a,
    horizon: 0xf0b483,
    haze: 0xe2b38a,
    sun: 0xffd6a0,
    sunDir: [0.42, 0.075, -1],
    sunSize: 0.0009,
    sunGlow: 1,
    sunIntensity: 3.6,
    hemiSky: 0xa7bad6,
    hemiGround: 0x6a5038,
    hemiIntensity: 0.85,
    clouds: 0.5,
    cloudLit: 0xffe4c4,
    cloudShade: 0x8b7f92,
    ridgeFar: 0xc8957c,
    ridgeNear: 0x8b6a5e,
    stars: 0,
    exposure: 0.95,
    fogNear: 45,
    fogFar: 235,
    bloom: 0.32,
    grade: { lift: [0.035, 0.03, 0.045], gain: [1.04, 1.0, 0.95], shadowTint: [-0.01, 0, 0.025], highTint: [0.03, 0.015, -0.01], saturation: 0.96, contrast: 1.07 },
  },
  {
    name: 'Noon Haze',
    a: 0xd8462a,
    b: 0x2f6fb0,
    skyTop: 0x3b78c0,
    horizon: 0xc9d6de,
    haze: 0xd6d6cc,
    sun: 0xfff3e0,
    sunDir: [-0.3, 0.55, -1],
    sunSize: 0.0007,
    sunGlow: 0.7,
    sunIntensity: 3.2,
    hemiSky: 0xbcd2ea,
    hemiGround: 0x8a7458,
    hemiIntensity: 1.0,
    clouds: 0.32,
    cloudLit: 0xffffff,
    cloudShade: 0xa9b4c2,
    ridgeFar: 0xb9bcbc,
    ridgeNear: 0x9a9286,
    stars: 0,
    exposure: 0.9,
    fogNear: 50,
    fogFar: 240,
    bloom: 0.22,
    grade: { lift: [0.03, 0.03, 0.035], gain: [1.02, 1.0, 0.97], shadowTint: [-0.01, 0, 0.02], highTint: [0.02, 0.01, 0], saturation: 0.92, contrast: 1.08 },
  },
  {
    name: 'Storm Front',
    a: 0xffa22e,
    b: 0xd8dde3,
    skyTop: 0x353e4c,
    horizon: 0x7c838c,
    haze: 0x868c90,
    sun: 0xcfd8e4,
    sunDir: [0.1, 0.35, -1],
    sunSize: 0,
    sunGlow: 0.5,
    sunIntensity: 1.6,
    hemiSky: 0x9aa4b2,
    hemiGround: 0x4a4640,
    hemiIntensity: 1.25,
    clouds: 0.85,
    cloudLit: 0x9ea6b0,
    cloudShade: 0x3c424c,
    ridgeFar: 0x6c7278,
    ridgeNear: 0x4c5056,
    stars: 0,
    exposure: 1.05,
    fogNear: 30,
    fogFar: 185,
    bloom: 0.4,
    grade: { lift: [0.03, 0.035, 0.045], gain: [0.98, 1.0, 1.03], shadowTint: [0, 0.005, 0.02], highTint: [0, 0, 0.01], saturation: 0.8, contrast: 1.12 },
  },
  {
    name: 'Ember Dusk',
    a: 0x2fb4c8,
    b: 0xffb35a,
    skyTop: 0x2a2f55,
    horizon: 0xe8865a,
    haze: 0xc08474,
    sun: 0xff9a5a,
    sunDir: [-0.38, 0.045, -1],
    sunSize: 0.0012,
    sunGlow: 1.3,
    sunIntensity: 3.0,
    hemiSky: 0x8a86c4,
    hemiGround: 0x5a4038,
    hemiIntensity: 1.15,
    clouds: 0.45,
    cloudLit: 0xffa47a,
    cloudShade: 0x5a4a6e,
    ridgeFar: 0xa85a52,
    ridgeNear: 0x6a3a3c,
    stars: 0.4,
    exposure: 1.0,
    fogNear: 42,
    fogFar: 225,
    bloom: 0.4,
    grade: { lift: [0.04, 0.025, 0.05], gain: [1.05, 0.98, 0.95], shadowTint: [0, -0.005, 0.03], highTint: [0.03, 0.01, -0.01], saturation: 1.0, contrast: 1.08 },
  },
  {
    name: 'Blue Hour',
    a: 0xff4a3a,
    b: 0x8fd0ff,
    skyTop: 0x0f1830,
    horizon: 0x4a5a7c,
    haze: 0x3e4a66,
    sun: 0xbcd4ff,
    sunDir: [0.3, 0.22, -1],
    sunSize: 0.0006,
    sunGlow: 0.22,
    sunIntensity: 1.5,
    hemiSky: 0x5a6a9a,
    hemiGround: 0x2a2c34,
    hemiIntensity: 1.0,
    clouds: 0.3,
    cloudLit: 0x6a7aa0,
    cloudShade: 0x252c44,
    ridgeFar: 0x34405a,
    ridgeNear: 0x232a3c,
    stars: 1.2,
    exposure: 1.25,
    fogNear: 40,
    fogFar: 215,
    bloom: 0.42,
    grade: { lift: [0.02, 0.025, 0.05], gain: [0.98, 1.0, 1.05], shadowTint: [0, 0.005, 0.03], highTint: [0.01, 0.01, 0.02], saturation: 0.95, contrast: 1.06 },
  },
];

// ---------------------------------------------------------------------------
// Biomes: what the ground, scenery and wildlife look like. The run starts
// over open sea, makes landfall on the main island, then pushes inland
// through a branching choice of island biomes to the volcanic caldera.
// ---------------------------------------------------------------------------
export type BiomeId = 'ocean' | 'jungle' | 'mushroom' | 'ruins' | 'canyon' | 'caldera';
export type PropKind =
  | 'spire' | 'stack' | 'boulder' | 'arch' | 'palm' | 'fern' | 'broadleaf'
  | 'shroom' | 'column' | 'portal' | 'moai' | 'basalt' | 'deadtree' | 'crystal';
export type BossKind = 'leviathan' | 'wyvern' | 'crawler' | 'stonehead' | 'serpent' | 'firedrake';

export interface Biome {
  id: BiomeId;
  name: string;
  blurb: string;
  /** Flats (sand, grass, moss, flagstone, ash). */
  groundA: number;
  /** Exposed rock on slopes and rock-type props. */
  groundB: number;
  /** Per-instance tints for coloured details (mushroom caps, topknots, crystals). */
  foliage: number[];
  /** Tints for growing things: fronds, ferns, moss, creepers. */
  plants: number[];
  water: number;
  wall: number;
  checker: number;
  lava: number;
  /** Horizon ridgeline height. */
  ridge: number;
  /** Photographed surfaces for the flats and the exposed rock, and how much of their own hue shows. */
  surfaces: { flat: SurfaceName; rock: SurfaceName; hue: number };
  /** Big scenery flanking the lane, by weight. */
  props: Partial<Record<PropKind, number>>;
  /** Low growth and debris that fills the ground between, by weight, and how thickly. */
  understory: Partial<Record<PropKind, number>>;
  understoryDensity: number;
  /** What stands in the flight lane as an obstacle, by weight. */
  obstacles: Partial<Record<PropKind, number>>;
  /** Set pieces: what gates the lane, and what lines an avenue. */
  gate: PropKind;
  avenue: PropKind;
  /** Instanced ground cover layers (grass, pebbles, spore buttons). */
  cover: CoverLayer[];
  /** Relative spawn weights of the wildlife. */
  roster: Partial<Record<BeastKind, number>>;
  /** Hide and markings of the wildlife. */
  hide: number;
  marking: number;
  boss: { kind: BossKind; name: string };
  titles: string[];
}

export const BIOMES: Record<BiomeId, Biome> = {
  ocean: {
    id: 'ocean',
    name: 'Open Sea',
    blurb: 'Sea stacks and skerries on the approach to the island.',
    groundA: 0xd8c298,
    groundB: 0x84786c,
    foliage: [0x5c7a3a, 0x6f8a44, 0x4a6a34],
    plants: [0x5c7a3a, 0x6f8a44, 0x4a6a34],
    water: 1,
    wall: 0,
    checker: 0,
    lava: 0,
    ridge: 0.3,
    surfaces: { flat: 'sand', rock: 'crag', hue: 0.5 },
    props: { stack: 1, boulder: 0.25 },
    understory: { boulder: 1 },
    understoryDensity: 0.25,
    obstacles: { stack: 1 },
    gate: 'arch',
    avenue: 'stack',
    cover: [
      { kind: 'reed', colorA: 0x6f7f34, colorB: 0x9a9a4e, density: 0.8, size: 1.1 },
      { kind: 'pebble', colorA: 0x8a8074, colorB: 0x5e5850, density: 0.35, size: 1.4 },
    ],
    roster: { flock: 1, leaper: 1.1, stalk: 0.7, serpent: 0.55 },
    hide: 0x3c5a66,
    marking: 0xe8d6a0,
    boss: { kind: 'leviathan', name: 'THE TIDEMAW LEVIATHAN' },
    titles: ['Shattered Sea', 'Gull Reach', 'Spindle Shoals', 'Brine Gate', 'Skerry Run'],
  },
  jungle: {
    id: 'jungle',
    name: 'Verdant Shore',
    blurb: 'Palm groves along the island coast.',
    groundA: 0x6c8438,
    groundB: 0x8c8064,
    foliage: [0x3f7a2a, 0x5a8f30, 0x2f6a2c],
    plants: [0x4a8a2c, 0x6a9c34, 0x36742e, 0x7fa83a],
    water: 0,
    wall: 0.45,
    checker: 0,
    lava: 0,
    ridge: 0.8,
    surfaces: { flat: 'grass', rock: 'mossrock', hue: 0.55 },
    props: { palm: 1, boulder: 0.2, spire: 0.12 },
    understory: { fern: 1, broadleaf: 0.8, boulder: 0.12 },
    understoryDensity: 1,
    obstacles: { palm: 1, spire: 0.2 },
    gate: 'arch',
    avenue: 'palm',
    cover: [
      { kind: 'grass', colorA: 0x4c7a22, colorB: 0x86a438, density: 0.95, size: 1.25, clear: 1.2 },
      { kind: 'flower', colorA: 0x4a7a28, colorB: 0x6a9a34, density: 0.28, size: 1.3, clear: 2 },
      { kind: 'pebble', colorA: 0x8a8070, colorB: 0x6a6458, density: 0.1, size: 1.1 },
    ],
    roster: { flock: 1, stalk: 0.8, serpent: 0.6, mammoth: 0.4 },
    hide: 0x4a5a2a,
    marking: 0xd8b03a,
    boss: { kind: 'wyvern', name: 'GREENSCALE WYVERN' },
    titles: ['Verdant Shore', 'Palm Run', 'Fernway', 'Coral Strand'],
  },
  mushroom: {
    id: 'mushroom',
    name: 'Sporewood',
    blurb: 'A forest of towering mushrooms.',
    groundA: 0x6a5c78,
    groundB: 0x74667c,
    foliage: [0xd8463a, 0xe08a3a, 0xb04a8a, 0x8a5ad8],
    plants: [0x3a8078, 0x5a5a9a, 0x7a4a90],
    water: 0,
    wall: 0.35,
    checker: 0,
    lava: 0,
    ridge: 0.7,
    surfaces: { flat: 'moss', rock: 'mossrock', hue: 0.35 },
    props: { shroom: 1, crystal: 0.18 },
    understory: { fern: 0.8, crystal: 0.22, broadleaf: 0.4 },
    understoryDensity: 0.7,
    obstacles: { shroom: 1 },
    gate: 'arch',
    avenue: 'shroom',
    cover: [
      { kind: 'grass', colorA: 0x54486a, colorB: 0x3e7a72, density: 0.8, size: 1.1, clear: 1.2 },
      { kind: 'button', colorA: 0x2aa894, colorB: 0x8a4ac8, density: 0.12, size: 0.95, glow: 0.9 },
      { kind: 'reed', colorA: 0x7a5a90, colorB: 0x4a8a80, density: 0.3, size: 1.1, clear: 3 },
    ],
    roster: { flock: 1.2, stalk: 1, serpent: 0.5, mammoth: 0.35 },
    hide: 0x5a3a5a,
    marking: 0x7ad8c0,
    boss: { kind: 'crawler', name: 'THE MYCELIUM CRAWLER' },
    titles: ['Sporewood', 'Cap Hollow', 'Mycel Vale', 'Puffball Glen'],
  },
  ruins: {
    id: 'ruins',
    name: 'Colonnade',
    blurb: 'Columns and stone heads on an ancient paved plain.',
    groundA: 0xc0b090,
    groundB: 0xa8967a,
    foliage: [0x8a2f24, 0x9a3a2a, 0x7a2a20],
    plants: [0x6a7a34, 0x84863e, 0x56682c],
    water: 0,
    wall: 0.3,
    checker: 1,
    lava: 0,
    ridge: 0.6,
    surfaces: { flat: 'dry', rock: 'crag', hue: 0.4 },
    props: { column: 1, moai: 0.4, boulder: 0.15 },
    understory: { boulder: 1, broadleaf: 0.7 },
    understoryDensity: 0.4,
    obstacles: { column: 1, moai: 0.25 },
    gate: 'portal',
    avenue: 'column',
    cover: [
      { kind: 'grass', colorA: 0x8a8248, colorB: 0x6a7a34, density: 0.5, size: 1.0, clear: 7 },
      { kind: 'pebble', colorA: 0xc8bca0, colorB: 0xa0947c, density: 0.12, size: 0.95 },
    ],
    roster: { flock: 1, stalk: 0.7, serpent: 0.6, mammoth: 0.5 },
    hide: 0x6a5a4a,
    marking: 0x3ab0d8,
    boss: { kind: 'stonehead', name: 'THE ELDER IDOL' },
    titles: ['Colonnade', 'Hall of Heads', 'Idol Steppe', 'Marble Way'],
  },
  canyon: {
    id: 'canyon',
    name: 'Sunscorch Canyon',
    blurb: 'Eroded spires in a deep red gorge.',
    groundA: 0xb08656,
    groundB: 0xb8764a,
    foliage: [0x8d6a52, 0x7a5c46, 0x9c7a5c],
    plants: [0x8a7a3e, 0x6e6a38, 0xa08a4a],
    water: 0,
    wall: 1,
    checker: 0,
    lava: 0,
    ridge: 1,
    surfaces: { flat: 'sand', rock: 'strata', hue: 0.6 },
    props: { spire: 1, deadtree: 0.25, boulder: 0.4 },
    understory: { boulder: 1, deadtree: 0.12 },
    understoryDensity: 0.45,
    obstacles: { spire: 1 },
    gate: 'arch',
    avenue: 'spire',
    cover: [
      { kind: 'reed', colorA: 0xa8904e, colorB: 0x7a7040, density: 0.45, size: 0.95, clear: 1.5 },
      { kind: 'pebble', colorA: 0xc89468, colorB: 0x9a6c48, density: 0.16, size: 1.0 },
    ],
    roster: { flock: 1, stalk: 0.8, serpent: 0.7, mammoth: 0.6 },
    hide: 0x6a4a34,
    marking: 0xe8742c,
    boss: { kind: 'serpent', name: 'THE DUNE SERPENT' },
    titles: ['Sunscorch Canyon', 'Red Gorge', 'Cinder Gate', 'Kestrel Run'],
  },
  caldera: {
    id: 'caldera',
    name: 'The Caldera',
    blurb: 'Basalt and lava at the island’s burning heart.',
    groundA: 0x443c38,
    groundB: 0x4a4240,
    foliage: [0x7a3a1a, 0x8a4a1a, 0x5a2a14],
    plants: [0x3a3028, 0x4a3426, 0x2c2622],
    water: 0,
    wall: 1.15,
    checker: 0,
    lava: 1,
    ridge: 1.3,
    surfaces: { flat: 'ash', rock: 'basalt', hue: 0.35 },
    props: { basalt: 1, deadtree: 0.3, boulder: 0.3 },
    understory: { boulder: 1, deadtree: 0.2 },
    understoryDensity: 0.45,
    obstacles: { basalt: 1 },
    gate: 'arch',
    avenue: 'basalt',
    cover: [
      { kind: 'pebble', colorA: 0x5a504c, colorB: 0x423a38, density: 0.2, size: 1.2 },
      { kind: 'button', colorA: 0xff6a1a, colorB: 0xff3a10, density: 0.05, size: 0.7, glow: 3 },
    ],
    roster: { flock: 1, stalk: 0.9, serpent: 0.8, mammoth: 0.7 },
    hide: 0x4a3a36,
    marking: 0xff7a2a,
    boss: { kind: 'firedrake', name: 'THE ASHEN FIREDRAKE' },
    titles: ['The Caldera', 'Ember Throne', 'Obsidian Lace', 'Hollow Sun'],
  },
};

const INLAND: BiomeId[] = ['jungle', 'mushroom', 'ruins', 'canyon'];

export interface SectorNode {
  id: string;
  title: string;
  biome: Biome;
  palette: SectorPalette;
  modifiers: ModifierId[];
  omega: number;
  rewardMul: number;
  seed: number;
}

/**
 * Three branch choices for the next sector, seeded per run. Sector 1 is
 * always the sea crossing and the last sector the caldera; in between each
 * branch leads into a different inland biome, favouring unvisited ones.
 */
export function generateNodeChoices(sector: number, runSeed: number, visited: readonly BiomeId[] = []): SectorNode[] {
  const rng = mulberry32(runSeed * 977 + sector * 7919);
  const ids = Object.keys(ELITE_MODIFIERS) as ModifierId[];
  let biomes: BiomeId[];
  if (sector === 1) biomes = ['ocean', 'ocean', 'ocean'];
  else if (sector >= SECTOR_COUNT) biomes = ['caldera', 'caldera', 'caldera'];
  else {
    const shuffle = (a: BiomeId[]) => {
      for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(rng() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
      }
      return a;
    };
    // Unvisited biomes first; revisits only fill the remaining branches.
    const fresh = shuffle(INLAND.filter((b) => !visited.includes(b)));
    const seen = shuffle(INLAND.filter((b) => visited.includes(b)));
    biomes = shuffle([...fresh, ...seen].slice(0, 3));
  }
  const nodes: SectorNode[] = [];
  const usedNames = new Set<string>();
  for (let i = 0; i < 3; i++) {
    // Risk ladder: one calm, one moderate, one hazardous route.
    const count = i === 0 ? (sector >= 4 ? 1 : 0) : i === 1 ? 1 : Math.min(3, 2 + (sector >= 3 ? 1 : 0));
    const mods: ModifierId[] = [];
    const pool = [...ids];
    for (let k = 0; k < count; k++) mods.push(pool.splice(Math.floor(rng() * pool.length), 1)[0]);
    const omega = mods.reduce((s, m) => s + ELITE_MODIFIERS[m].omega, 0);
    const biome = BIOMES[biomes[i]];
    let name = biome.titles[Math.floor(rng() * biome.titles.length)];
    for (let guard = 0; usedNames.has(name) && guard < 20; guard++) name = biome.titles[Math.floor(rng() * biome.titles.length)];
    usedNames.add(name);
    nodes.push({
      id: `${sector}-${i}`,
      title: name,
      biome,
      palette: PALETTES[(sector - 1 + i * 2) % PALETTES.length],
      modifiers: mods,
      omega,
      rewardMul: 1 + 0.25 * omega,
      seed: Math.floor(rng() * 1e9),
    });
  }
  return nodes;
}

// ---------------------------------------------------------------------------
// Wave director: spends difficulty points on wildlife every cycle.
// ---------------------------------------------------------------------------
export interface Spawner {
  spawnFlock(count: number, rng: () => number): void;
  spawnLeapers(count: number, rng: () => number): void;
  spawnStalk(rng: () => number): void;
  spawnSerpent(rng: () => number): void;
  spawnMammoth(rng: () => number): void;
  spawnProp(kind: PropKind, x: number, scale: number, hue: number): void;
  /** A shard of the pickup trail; `last` closes a trail of `n`. */
  spawnShard(x: number, y: number, trail: number, n: number): void;
  /** Sum of the costs of all live enemies. */
  aliveCost(): number;
}

/** Weighted choice from a table. */
export function weighted<K extends string>(table: Partial<Record<K, number>>, r: number): K {
  const e = Object.entries(table) as [K, number][];
  let t = r * e.reduce((a, o) => a + o[1], 0);
  for (const [k, w] of e) if ((t -= w) <= 0) return k;
  return e[e.length - 1][0];
}

/**
 * A stretch of the course. Each has its own scenery rhythm, share of the
 * wave budget (`threat`) and look, so a sector reads as a sequence of places
 * rather than one long scatter.
 */
type BeatKind = 'open' | 'gates' | 'slalom' | 'avenue' | 'thicket' | 'ambush' | 'breather';
interface Beat {
  kind: BeatKind;
  /** Rail distance at which it starts and ends. */
  from: number;
  to: number;
  threat: number;
}
const BEATS: Record<BeatKind, { len: number; threat: number }> = {
  open: { len: 420, threat: 1 },
  gates: { len: 460, threat: 0.55 },
  slalom: { len: 420, threat: 0.65 },
  avenue: { len: 440, threat: 1.05 },
  thicket: { len: 460, threat: 0.7 },
  ambush: { len: 420, threat: 1.6 },
  breather: { len: 200, threat: 0.15 },
};
/** Clear space either side of the guaranteed flight line. */
const PATH_CLEAR = 3.1;

export class WaveDirector {
  private budget = 0;
  private cycleTimer = 1.2;
  private rng: () => number;
  /** Separate stream for scenery, so the course is identical however the fight goes. */
  private readonly course: () => number;
  private readonly beats: Beat[] = [];
  private readonly phase: [number, number, number];
  private dist = 0;
  private nextFlank = 0;
  private nextUnder = 0;
  private nextLane = 60;
  private nextShard = 90;
  private laneSide = 1;
  private trail = 0;
  private trailLeft = 0;
  private trailLen = 0;
  /** Current D(t,S) — exposed for HUD/debug. */
  current = 0;

  constructor(
    private readonly sector: number,
    private readonly omega: number,
    private readonly effects: ModifierEffects,
    private readonly biome: Biome,
    seed: number,
  ) {
    this.rng = mulberry32(seed);
    this.course = mulberry32(seed ^ 0x5bd1e995);
    const c = this.course;
    this.phase = [c() * 6.28, c() * 6.28, c() * 6.28];
    // Course grammar: ease in, then alternate skill beats and fights, never
    // repeating a beat, with a breather after each pair.
    let at = 0;
    const add = (kind: BeatKind) => {
      const b = BEATS[kind];
      const len = b.len * (0.85 + 0.3 * c());
      this.beats.push({ kind, from: at, to: at + len, threat: b.threat });
      at += len;
    };
    add('open');
    const skill: BeatKind[] = ['gates', 'slalom', 'thicket'];
    const fight: BeatKind[] = ['avenue', 'ambush', 'open'];
    let si = Math.floor(c() * 3);
    let fi = Math.floor(c() * 3);
    while (at < 12000) {
      add(skill[si]);
      add(fight[fi]);
      add('breather');
      si = (si + 1 + Math.floor(c() * 2)) % 3;
      fi = (fi + 1 + Math.floor(c() * 2)) % 3;
    }
  }

  static readonly CYCLE = 2.0;

  /** The flight line the course is built around: always passable. */
  pathX(d: number): number {
    const p = this.phase;
    return 4.4 * Math.sin(d * 0.0125 + p[0]) + 2.2 * Math.sin(d * 0.029 + p[1]);
  }
  pathY(d: number): number {
    return 3.1 + 1.9 * Math.sin(d * 0.017 + this.phase[2]);
  }

  private beatAt(d: number): Beat {
    for (const b of this.beats) if (d < b.to) return b;
    return this.beats[this.beats.length - 1];
  }

  /** Lays the course. Everything spawns at the horizon as the rail reaches its mark. */
  private build(spawner: Spawner): void {
    const c = this.course;
    const b = this.biome;
    const d = this.dist;
    const beat = this.beatAt(d);
    const flank = (x: number, big = 1) => spawner.spawnProp(weighted(b.props, c()), x, (0.85 + c() * 0.75) * big, c());

    if (d >= this.nextFlank) {
      if (beat.kind === 'avenue') {
        // Colonnade: matched pairs at an even beat.
        this.nextFlank = d + 21;
        const s = 1.12;
        spawner.spawnProp(b.avenue, -11.5, s, 0.31);
        spawner.spawnProp(b.avenue, 11.5, s, 0.31);
        if (c() < 0.5) flank((c() < 0.5 ? -1 : 1) * (19 + c() * 14), 1.2);
      } else {
        const dense = beat.kind === 'thicket' ? 0.45 : beat.kind === 'breather' ? 1.5 : 1;
        this.nextFlank = d + (6 + c() * 13) * dense;
        const side = c() < 0.5 ? -1 : 1;
        // Bigger specimens stand further out, framing the lane.
        const out = c();
        flank(side * (12 + out * 22), 0.85 + out * 0.6);
      }
    }
    if (b.understoryDensity > 0 && d >= this.nextUnder) {
      this.nextUnder = d + (2.2 + c() * 3.4) / b.understoryDensity;
      const x = (c() < 0.5 ? -1 : 1) * (4 + c() * c() * 20 + c() * 3);
      const kind = weighted(b.understory, c());
      // Solid debris stays off the flight line; soft growth may go anywhere.
      const soft = kind === 'fern' || kind === 'broadleaf';
      if (soft || Math.abs(x) > 10.5) spawner.spawnProp(kind, x, 0.8 + c() * 0.9, c());
    }

    if (d >= this.nextLane) {
      const px = this.pathX(d);
      const obstacle = (x: number, s: number) => {
        if (Math.abs(x - px) >= PATH_CLEAR + s * 0.9 && Math.abs(x) < 10.5) spawner.spawnProp(weighted(b.obstacles, c()), x, s, c());
      };
      switch (beat.kind) {
        case 'gates':
          this.nextLane = d + 105 + c() * 35;
          // The opening swallows the whole flight line, so steering to the shards is always safe.
          spawner.spawnProp(b.gate, Math.max(-3.2, Math.min(3.2, px * 0.6)), 1, 0.5);
          break;
        case 'slalom':
          this.nextLane = d + 40 + c() * 12;
          this.laneSide = px > 0 ? -1 : 1;
          obstacle(px + this.laneSide * (4.4 + c() * 1.2), 0.95 + c() * 0.25);
          obstacle(px - this.laneSide * (5.4 + c() * 2), 0.95 + c() * 0.25);
          break;
        case 'thicket':
          this.nextLane = d + 17 + c() * 14;
          obstacle((c() - 0.5) * 20, 0.75 + c() * 0.5);
          break;
        case 'avenue':
        case 'breather':
          this.nextLane = d + 60;
          break;
        default:
          this.nextLane = d + 42 + c() * 45;
          obstacle((c() - 0.5) * 18, 0.8 + c() * 0.45);
      }
    }

    // Shard trails trace the flight line, densest through the set pieces.
    if (d >= this.nextShard) {
      if (this.trailLeft <= 0) {
        this.trail++;
        this.trailLen = this.trailLeft = 7 + Math.floor(c() * 5);
      }
      spawner.spawnShard(this.pathX(d), this.pathY(d), this.trail, this.trailLen);
      this.trailLeft--;
      const skillBeat = beat.kind === 'gates' || beat.kind === 'slalom' || beat.kind === 'breather';
      this.nextShard = d + (this.trailLeft > 0 ? 9 : skillBeat ? 50 : 130 + c() * 90);
    }
  }

  update(dt: number, t: number, spawner: Spawner, spawning: boolean, rail: number, course = true): void {
    const sector = this.effects.story ? 1 + (this.sector - 1) * STORY.sectorScale : this.sector;
    const D = difficulty(t, sector, this.effects.story ? 0 : this.omega);
    this.current = D;
    this.dist += rail * dt;
    if (course) this.build(spawner);

    if (!spawning) return;
    this.cycleTimer -= dt;
    if (this.cycleTimer > 0) return;
    this.cycleTimer += WaveDirector.CYCLE;

    // Accrue points; carry half of any unspent remainder to the next cycle.
    // Beasts arrive about as fast as the scenery, so pressure follows the beat
    // the player is about to enter; skill sections stay readable.
    const threat = this.beatAt(this.dist).threat;
    this.budget = Math.min(this.budget * 0.5 + D * 1.5 * threat, D * 3);
    const cap = (4 + D * 2.4) * Math.max(0.5, threat);
    let guard = 6;
    while (guard-- > 0 && this.budget >= 1 && spawner.aliveCost() < cap) {
      const kind = this.pick(t);
      switch (kind) {
        case 'mammoth':
          spawner.spawnMammoth(this.rng);
          break;
        case 'serpent':
          spawner.spawnSerpent(this.rng);
          break;
        case 'stalk':
          spawner.spawnStalk(this.rng);
          break;
        case 'leaper':
        case 'flock': {
          const n = Math.max(1, Math.min(Math.floor(this.budget), 3 + Math.floor(this.rng() * 3)));
          if (kind === 'leaper') spawner.spawnLeapers(n + Math.floor(this.effects.swarmBonus / 2), this.rng);
          else spawner.spawnFlock(n + this.effects.swarmBonus, this.rng);
          this.budget -= n;
          continue;
        }
      }
      this.budget -= ENEMY_COST[kind];
    }
  }

  /** Weighted pick among the biome's wildlife that the budget can afford. */
  private pick(t: number): BeastKind {
    const big = this.sector >= 2 || t > 45;
    const opts: [BeastKind, number][] = [];
    for (const [k, w] of Object.entries(this.biome.roster) as [BeastKind, number][]) {
      if (ENEMY_COST[k] > this.budget) continue;
      if ((k === 'mammoth' || k === 'serpent') && !big && !(k === 'serpent' && t > 20)) continue;
      opts.push([k, w]);
    }
    if (opts.length === 0) return 'flock';
    let r = this.rng() * opts.reduce((s, o) => s + o[1], 0);
    for (const [k, w] of opts) {
      r -= w;
      if (r <= 0) return k;
    }
    return opts[opts.length - 1][0];
  }
}
