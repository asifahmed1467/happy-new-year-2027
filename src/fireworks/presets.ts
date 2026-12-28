import type { PresetName } from '../core/contracts';
import { alpona, crossette, curtain, palm, ring, sphere, strobe, willow, type Pattern } from './patterns';
import { RAYS } from './words';

/** one group of stars inside a shell */
export interface Part {
  pattern: Pattern;
  stars: number;
  v: number;
  tail: number;
}

export interface Preset {
  parts: readonly Part[];
  /** drag, gravity */
  k: number; g: number;
  life: number; stitch: number;
  /** pixels at 2160p */
  width: number;
  intensity: number;
  twinkle: number;
  /** crossette: fraction of life at which every star splits into four (0 = never) */
  split: number;
  /** brightness of the newborn shell, and seconds until it reaches full brightness */
  openFrom: number; openTime: number;
  /** words instead of stars */
  word: boolean;
  /** newborn centre dimming, as a fraction of the shell's current radius */
  core: number;
  /** seconds of head start, so that the break already reads as rays */
  lead: number;
  /** deep saturated gold instead of the thread's own colours, with a fixed dim centre */
  curtain: boolean;
  /** how much light the shell throws on the world, as an equivalent star count */
  light: number;
}

interface Extra {
  twinkle?: number; split?: number; openFrom?: number; openTime?: number; word?: boolean; light?: number; core?: number; lead?: number; curtain?: boolean;
  more?: Part;
}

function preset(
  pattern: Pattern, stars: number, v: number, k: number, g: number, tail: number, life: number,
  stitch: number, width: number, intensity: number, x: Extra = {},
): Preset {
  const parts: Part[] = [{ pattern, stars, v, tail }];
  if (x.more) parts.push(x.more);
  return {
    parts, k, g, life, stitch, width, intensity,
    twinkle: x.twinkle ?? 0,
    split: x.split ?? 0,
    openFrom: x.openFrom ?? 0.16,
    openTime: x.openTime ?? 1.3,
    word: x.word ?? false,
    core: x.core ?? 0.5,
    lead: x.lead ?? 0,
    curtain: x.curtain ?? false,
    light: x.light ?? parts.reduce((n, p) => n + p.stars, 0),
  };
}

// hundreds of overlapping gold stars need a long, deep hold-back
const WILLOW = { openFrom: 0.05, openTime: 2.3 };

export const PRESETS: Record<PresetName, Preset> = {
  willowHero: preset(willow, 1050, 37, 1.05, 6, 2.5, 6.0, 1.55, 3, 2.2, { ...WILLOW, openFrom: 0.14, lead: 0.2, core: 0.65 }),
  willowSide: preset(willow, 500, 26, 0.95, 5.5, 2.0, 5.0, 1.45, 3, 2.0, WILLOW),
  alponaBig: preset(alpona, 720, 58, 1.9, 2.2, 0.7, 4.2, 1.1, 3.5, 2.4, { openFrom: 0.1, openTime: 1.6, core: 0.25 }),
  alponaSmall: preset(alpona, 420, 38, 1.9, 2.2, 0.65, 3.6, 0.9, 3, 2.4, { openFrom: 0.1, openTime: 1.5, core: 0.25 }),
  peony: preset(sphere, 420, 44, 1.8, 4, 0.6, 3.0, 1.1, 3, 2.2),
  pistil: preset(sphere, 160, 18, 1.8, 4, 0.4, 3.0, 0.9, 3, 2.2),
  palm: preset(palm, 196, 40, 1.2, 7, 1.3, 4.0, 1.1, 5, 2.6, { openFrom: 0.3 }),
  ringed: preset(sphere, 300, 34, 1.9, 4, 0.5, 3.0, 1.1, 3, 2.2, { more: { pattern: ring, stars: 140, v: 52, tail: 0.35 } }),
  crossette: preset(crossette, 60, 34, 1.5, 4, 0.5, 3.2, 0.9, 4, 2.4, { split: 0.45, openFrom: 0.4, light: 240, core: 0.3 }),
  jonaki: preset(strobe, 260, 30, 1.6, 2, 0.19, 4.5, 0.9, 5.2, 3.3, { twinkle: 1, openFrom: 0.3 }),
  wordBurst: preset(sphere, RAYS, 55, 1.8, 4, 0, 3.8, 0.5, 3.6, 2.4, { word: true, light: 420 }),
  count: preset(sphere, 120, 20, 2.0, 3, 0.4, 1.6, 0.8, 3, 1.6, { openFrom: 0.3, openTime: 0.8 }),
  // five of these hang side by side at 51.0: wide, heavy, long-tailed, running off the edges
  // drag and gravity are high, so within a second the threads have stopped flying out and hang
  curtain: preset(curtain, 460, 68, 2.4, 57, 3.2, 6.5, 1.5, 3.2, 1.7,
    { openFrom: 0.12, openTime: 0.9, core: 0.45, lead: 0.08, curtain: true, light: 170 }),
};
