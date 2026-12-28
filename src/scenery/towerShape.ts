// Tested Eiffel geometry from PROMPT.md 7.2 (unit height, y = 0 at the ground). Do not redesign.
import type { Vec3 } from '../gl/stitch';

export interface TowerLine { pts: Vec3[]; w: number; y0: number; kind: 'frame' | 'brace' | 'platform' }

const LEVELS = [0.173, 0.348, 0.836];
const KEYS = [[0, .189], [.06, .158], [.12, .130], [.173, .108], [.25, .080], [.348, .057], [.45, .040], [.6, .0265], [.75, .018], [.836, .0145], [.9, .009]];
const half = (y: number): number => {
  for (let i = 1; i < KEYS.length; i++) {
    if (y <= KEYS[i][0]) {
      const [a, A] = KEYS[i - 1], [b, B] = KEYS[i];
      return A + (B - A) * (y - a) / (b - a);
    }
  }
  return .006;
};
const leg = (y: number): number => (y < .348 ? Math.min(.076 - .075 * y, half(y)) : half(y));

export function eiffelTower(): TowerLine[] {
  const out: TowerLine[] = [];
  const add = (pts: Vec3[], w: number, kind: TowerLine['kind'] = 'frame'): void => {
    out.push({ pts, w, kind, y0: Math.min(...pts.map((p) => p[1])) });
  };
  const quad = [[1, 1], [-1, 1], [-1, -1], [1, -1]];
  const at = (sx: number, sz: number, y: number, i: number, j: number): Vec3 => {
    const h = half(y), l = leg(y);
    return [sx * (h - i * l), y, sz * (h - j * l)];
  };
  for (const [sx, sz] of quad) {
    const N = 58, ys = Array.from({ length: N + 1 }, (_, i) => .836 * (i / N) ** 1.1);
    for (const [i, j] of [[0, 0], [1, 0], [0, 1], [1, 1]]) add(ys.map((y) => at(sx, sz, y, i, j)), i + j ? .7 : 1);
    for (let n = 0; n < N; n++) {
      const a = ys[n], b = ys[n + 1];
      add([at(sx, sz, a, 0, 0), at(sx, sz, b, 1, 0)], .35, 'brace'); add([at(sx, sz, a, 1, 0), at(sx, sz, b, 0, 0)], .35, 'brace');
      add([at(sx, sz, a, 0, 0), at(sx, sz, b, 0, 1)], .35, 'brace'); add([at(sx, sz, a, 0, 1), at(sx, sz, b, 0, 0)], .35, 'brace');
    }
  }
  const square = (y: number, r: number, w: number): void =>
    add([[r, y, r], [-r, y, r], [-r, y, -r], [r, y, -r], [r, y, r]], w, 'platform');
  LEVELS.forEach((y, k) => { for (let s = 0; s < 3; s++) square(y + s * .007, half(y) + [.012, .010, .007][k], 1.3); });
  for (let f = 0; f < 4; f++) {
    for (const lift of [0, .012]) {
      const pts: Vec3[] = [];
      for (let i = 0; i <= 40; i++) {
        const a = Math.PI * i / 40, r = .100 + lift;
        const u = Math.cos(a) * r, y = .045 + Math.sin(a) * (.098 + lift), h = half(y) - .004;
        const faces: Vec3[] = [[u, y, h], [h, y, u], [u, y, -h], [-h, y, u]];
        pts.push(faces[f]);
      }
      add(pts, .8);
    }
  }
  add([[0, .836, 0], [0, 1, 0]], 1.4);
  for (const [sx, sz] of quad) add([[sx * .012, .86, sz * .012], [0, .93, 0]], .9);
  return out.sort((a, b) => a.y0 - b.y0);
}
