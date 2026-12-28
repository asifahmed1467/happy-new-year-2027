// Star velocity patterns. Every function returns the launch velocity of star i of n; R = speed in units/s.
import type { Rng } from '../core/rng';

export type Velocity = [number, number, number];
export type Pattern = (i: number, n: number, r: Rng, R: number) => Velocity;

const GOLDEN = Math.PI * (3 - Math.sqrt(5));

export const sphere: Pattern = (i, n, r, R) => {
  const y = 1 - (2 * (i + 0.5)) / n;
  const q = Math.sqrt(1 - y * y);
  const a = i * GOLDEN;
  const v = R * (0.96 + 0.08 * r());
  return [q * Math.cos(a) * v, y * v, q * Math.sin(a) * v];
};

export const ring: Pattern = (i, n, _r, R) => {
  const a = (i / n) * Math.PI * 2;
  return [Math.cos(a) * R, Math.sin(a) * R * 0.34 + Math.cos(a) * R * 0.22, Math.sin(a) * R * 0.9];
};

export const palm: Pattern = (i, _n, r, R) => {
  const arm = i % 14;
  const a = (arm / 14) * Math.PI * 2 + 0.2;
  const v = R * (0.8 + 0.2 * r());
  const s = (): number => (r() - 0.5) * 0.07;
  return [(Math.cos(a) + s()) * v, (Math.sin(a) * 0.85 + 0.25 + s()) * v, (Math.sin(a * 3) * 0.35 + s()) * v];
};

/** nested petal outlines, drawn face-on */
export const alpona: Pattern = (i, n, r, R) => {
  const L = [[0.36, 6, 0.3], [0.68, 8, 0.26], [1, 16, 0.16]];
  const u = i / n;
  const l = u < 0.18 ? 0 : u < 0.5 ? 1 : 2;
  const lo = [0, 0.18, 0.5][l];
  const hi = [0.18, 0.5, 1][l];
  const a = ((u - lo) / (hi - lo)) * Math.PI * 2;
  const [b, p, d] = L[l];
  const v = R * b * (1 - d + d * Math.pow(Math.abs(Math.cos((a * p) / 2)), 0.7) * 1.6);
  return [Math.cos(a) * v, Math.sin(a) * v, (r() - 0.5) * R * 0.05];
};

/** a sphere with uneven speeds, so the willow's rim is not drawn with a compass */
export const willow: Pattern = (i, n, r, R) => sphere(i, n, r, R * (0.84 + 0.24 * r()));

/** jonaki (firefly): a plain sphere; the twinkle and the short tail make the character */
export const strobe: Pattern = sphere;

/** crossette parents: a sphere. The four children of each are computed in the star shader. */
export const crossette: Pattern = sphere;

/** the finale curtain: a willow thrown wide and upward, so that it arcs over and hangs */
export const curtain: Pattern = (i, n, r, R) => {
  const [x, y, z] = willow(i, n, r, R);
  return [x * 1.25, y * 0.65 + R * 0.28, z * 0.8];
};
