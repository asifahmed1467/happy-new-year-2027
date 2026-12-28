import type { PresetName } from '../core/contracts';
import { alpona, palm, sphere, willow, type Pattern } from './patterns';

export interface Preset {
  pattern: Pattern;
  stars: number;
  /** speed, drag, gravity */
  v: number; k: number; g: number;
  tail: number; life: number; stitch: number;
  /** pixels at 2160p */
  width: number;
  intensity: number;
  twinkle: number;
}

const preset = (
  pattern: Pattern, stars: number, v: number, k: number, g: number, tail: number, life: number,
  stitch: number, width: number, intensity: number, twinkle = 0,
): Preset => ({ pattern, stars, v, k, g, tail, life, stitch, width, intensity, twinkle });

export const PRESETS: Record<PresetName, Preset> = {
  willowHero: preset(willow, 1050, 37, 1.05, 6, 2.5, 6.0, 1.55, 3, 2.2),
  willowSide: preset(willow, 500, 26, 0.95, 5.5, 2.0, 5.0, 1.45, 3, 2.0),
  alponaBig: preset(alpona, 720, 62, 1.9, 2.2, 1.0, 4.2, 1.1, 3.5, 3.0),
  alponaSmall: preset(alpona, 420, 38, 1.9, 2.2, 0.9, 3.6, 0.9, 3, 3.0),
  peony: preset(sphere, 420, 44, 1.8, 4, 0.6, 3.0, 1.1, 3, 2.2),
  pistil: preset(sphere, 160, 18, 1.8, 4, 0.4, 3.0, 0.9, 3, 2.2),
  palm: preset(palm, 196, 40, 1.2, 7, 1.3, 4.0, 1.1, 5, 2.6),
  ringed: preset(sphere, 300, 34, 1.9, 4, 0.5, 3.0, 1.1, 3, 2.2),
  crossette: preset(sphere, 60, 34, 1.5, 4, 0.5, 3.2, 0.9, 4, 2.4),
  jonaki: preset(sphere, 260, 30, 1.6, 2, 0.15, 4.5, 0.9, 4, 2.6, 1),
  wordBurst: preset(sphere, 30, 44, 1.8, 3, 0, 3.8, 0.5, 3, 2.4),
  count: preset(sphere, 120, 20, 2.0, 3, 0.4, 1.6, 0.8, 3, 1.6),
};
