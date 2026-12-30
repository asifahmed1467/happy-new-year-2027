// The National Martyrs' Memorial at Savar (Jatiya Smriti Soudho), in unit height, y = 0 at the ground.
// Seven folded triangular walls: the tallest stands on the narrowest base, the lowest spreads widest.
import type { Vec3 } from '../gl/stitch';

export interface MemorialLine { pts: Vec3[]; w: number; y0: number; kind: 'edge' | 'face' | 'plinth' }

/** height, half width at the ground, depth (the widest wall stands in front) */
export const WALLS: readonly (readonly [number, number, number])[] = [
  [1.0, 0.075, -0.09], [0.84, 0.15, -0.06], [0.69, 0.23, -0.03], [0.555, 0.31, 0],
  [0.43, 0.39, 0.03], [0.32, 0.47, 0.06], [0.225, 0.555, 0.09],
];
/** width of each lit face at the ground */
const FACE = 0.05;

/** half width of the whole monument at height y */
export const spread = (y: number): number =>
  WALLS.reduce((most, [h, w]) => Math.max(most, w * (1 - y / h)), 0);

export function memorial(): MemorialLine[] {
  const out: MemorialLine[] = [];
  const add = (pts: Vec3[], w: number, kind: MemorialLine['kind']): void => {
    out.push({ pts, w, kind, y0: Math.min(...pts.map((p) => p[1])) });
  };
  WALLS.forEach(([h, w, z]) => {
    const inner = Math.max(0.012, w - FACE);
    const top = h * (1 - FACE * 0.9);
    for (const side of [-1, 1]) {
      // the ridge and the fold of one face; the folds turn away from the viewer
      add([[side * w, 0, z], [0, h, z]], 1.15, 'edge');
      add([[side * inner, 0, z - 0.02], [0, top, z]], 0.7, 'edge');
      // stitched hatching between them, so each face reads as a solid wall
      const rungs = Math.round(h * 46);
      for (let i = 1; i < rungs; i++) {
        const u = i / rungs;
        add([
          [side * w * (1 - u), h * u, z],
          [side * inner * (1 - u), top * u, z - 0.02 * (1 - u)],
        ], 0.6, 'face');
      }
    }
  });
  add([[0, 0, -0.09], [0, 1, -0.09]], 0.9, 'edge');
  // three broad steps
  [0.66, 0.62, 0.58].forEach((half, i) => {
    const y = i * 0.014;
    add([[-half, y, 0.13 - i * 0.012], [half, y, 0.13 - i * 0.012]], 1.1, 'plinth');
  });
  return out.sort((a, b) => a.y0 - b.y0);
}
