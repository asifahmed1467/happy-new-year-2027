import type { Quality } from './contracts';

export const TIERS: readonly Quality[] = [
  { name: 'ultra', longestSide: 3840, stars: 1.0, reflectionScale: 1 / 2, bloomLevels: 6 },
  { name: 'high', longestSide: 2560, stars: 0.85, reflectionScale: 1 / 2, bloomLevels: 6 },
  { name: 'medium', longestSide: 1920, stars: 0.65, reflectionScale: 1 / 3, bloomLevels: 5 },
  { name: 'low', longestSide: 1280, stars: 0.45, reflectionScale: 1 / 4, bloomLevels: 4 },
];
