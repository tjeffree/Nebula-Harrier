import { heroine, HEROINE_BONES } from './heroine.mjs';
import * as B from './beasts.mjs';
import * as P from './scenery.mjs';

const beast = (build, bones, weight = 3) => ({ file: 'beasts.mjs', build, bones, weight });
const prop = (build, weight = 2) => ({ file: 'scenery.mjs', build, weight });

/** Every baked model: builder, its source file (for caching), skeleton and rough cost. */
export const MODELS = {
  heroine: { file: 'heroine.mjs', build: heroine, bones: HEROINE_BONES, weight: 10 },

  ...Object.fromEntries(['drake', 'wyvern', 'serpent', 'sea', 'hydra'].map((k) => [`head_${k}`, beast(() => B.head(k), B.HEAD_BONES, 6)])),
  head_crawler: beast(B.crawlerHead, B.HEAD_BONES, 5),
  serpent_land: beast(() => B.serpentBody(false), B.SERPENT_BONES, 5),
  serpent_sea: beast(() => B.serpentBody(true), B.SERPENT_BONES, 5),
  ...Object.fromEntries(['leviathan', 'serpent', 'wyvern', 'firedrake', 'crawler'].map((k) => [`boss_${k}`, beast(() => B.bossBody(k), B.BOSS_BONES[k], 12)])),
  razorwing: beast(B.razorwing, undefined, 2),
  razorwing_wingR: beast(() => B.razorwingWing(1)),
  razorwing_wingL: beast(() => B.razorwingWing(-1)),
  leaper: beast(B.leaper),
  stalk: beast(B.stalk, B.STALK_BONES, 4),
  stalk_base: beast(B.stalkBase),
  mammoth: beast(B.mammoth, B.MAMMOTH_BONES, 12),
  ...Object.fromEntries(['tuskL', 'tuskR', 'brow', 'plateL', 'plateR'].map((k) => [`mammoth_${k}`, beast(() => B.mammothPart(k), undefined, 1)])),

  spire0: prop(() => P.spire(0), 4),
  spire1: prop(() => P.spire(1), 4),
  stack0: prop(() => P.stack(0), 4),
  stack1: prop(() => P.stack(1), 4),
  arch: prop(P.arch, 7),
  boulder0: prop(() => P.boulder(0)),
  boulder1: prop(() => P.boulder(1)),
  basalt0: prop(() => P.basalt(0), 4),
  basalt1: prop(() => P.basalt(1), 4),
  column0: prop(() => P.column(0), 4),
  column1: prop(() => P.column(1), 4),
  portal: prop(P.portal, 7),
  moai: prop(P.moai, 4),
  idol: { ...prop(P.idol, 12), bones: P.IDOL_BONES },
  rune: prop(P.rune),
  fissures0: prop(() => P.fissures(0), 1),
  fissures1: prop(() => P.fissures(1), 1),
  palm0: prop(() => P.palm(0)),
  palm1: prop(() => P.palm(1)),
  fern: prop(P.fern, 1),
  broadleaf: prop(P.broadleaf, 1),
  shroom0: prop(() => P.shroom(0), 4),
  shroom1: prop(() => P.shroom(1), 4),
  deadtree: prop(P.deadtree, 3),
  crystal: prop(P.crystal, 1),
};
