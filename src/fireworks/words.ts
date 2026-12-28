// Geometry of the word burst: rays spelling HAPPY NEW YEAR, as line segments in velocity space.
import { GLYPH_H, GLYPH_W, glyphStrokes } from '../core/glyphs';
import type { Rng } from '../core/rng';

const TEXT = 'HAPPY NEW YEAR';
export const RAYS = 30;
/** each letter sits this much further out than the one before it, so the letters grow outwards */
const GROWTH = 1.15;
const SPACE = 0.55;
export const WORD_FLOATS = 7;

/** ax, ay, bx, by, arcA, arcB, weight for every piece of every letter. `speed` = the longest ray's speed. */
export function wordSegments(r: Rng, speed: number): Float32Array {
  const data: number[] = [];
  for (let ray = 0; ray < RAYS; ray++) {
    // half a step of offset: no ray points straight up or down, so "left half" is never ambiguous
    const angle = ((ray + 0.5) / RAYS) * Math.PI * 2 + (r() - 0.5) * 0.045;
    const length = speed * (0.8 + 0.2 * r());
    const dx = Math.cos(angle), dy = Math.sin(angle);
    const left = dx < 0;
    // on the left half the word runs inwards and every letter is turned by 180 degrees
    const chars = left ? [...TEXT].reverse() : [...TEXT];
    const ux = left ? -dx : dx, uy = left ? -dy : dy;
    let total = -1;
    for (const ch of chars) total += ch === ' ' ? SPACE : 1;
    let q = 0;
    for (const ch of chars) {
      if (ch === ' ') { q += SPACE; continue; }
      const radius = length * Math.pow(GROWTH, q - total);
      const sx = (radius * 0.108) / GLYPH_W;
      const sy = (radius * 0.168) / GLYPH_H;
      const weight = 0.07 + 0.93 * Math.pow(radius / length, 1.8);
      for (const stroke of glyphStrokes(ch, 5)) {
        let arc = 0;
        let px = 0, py = 0;
        for (let i = 0; i < stroke.length; i++) {
          const along = (stroke[i][0] - GLYPH_W / 2) * sx;
          const up = (GLYPH_H / 2 - stroke[i][1]) * sy;
          const x = dx * radius + ux * along - uy * up;
          const y = dy * radius + uy * along + ux * up;
          if (i > 0) {
            const next = arc + Math.hypot(x - px, y - py);
            data.push(px, py, x, y, arc, next, weight);
            arc = next;
          }
          px = x;
          py = y;
        }
      }
      q += 1;
    }
  }
  return new Float32Array(data);
}
