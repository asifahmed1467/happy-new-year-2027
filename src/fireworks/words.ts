// Geometry of the word burst: rays spelling HAPPY NEW YEAR, as line segments in velocity space.
import { GLYPH_H, GLYPH_W, glyphStrokes } from '../core/glyphs';
import type { Rng } from '../core/rng';

const TEXT = 'HAPPY NEW YEAR';
export const RAYS = 18;
/** the words live between this fraction of the ray and its end; inside it there is only a faint tail */
const INNER = 0.45;
const SPACE = 0.55;
export const WORD_FLOATS = 8;

/** ax, ay, bx, by, arcA, arcB, weight, sag for every piece of every ray. `speed` = the longest ray's speed. */
export function wordSegments(r: Rng, speed: number): Float32Array {
  const data: number[] = [];
  for (let ray = 0; ray < RAYS; ray++) {
    // half a step of offset: no ray points straight up or down, so "left half" is never ambiguous
    const angle = ((ray + 0.5) / RAYS) * Math.PI * 2 + (r() - 0.5) * 0.08;
    // long and short alternate, so the burst has a ragged rim instead of the edge of a printed disc
    const length = speed * (ray % 2 ? 0.72 + 0.14 * r() : 0.88 + 0.14 * r());
    const sag = 0.4 + 2.2 * r();
    // every ray arcs over like a falling thread: it turns towards the ground as it goes out
    const bend = (0.11 + 0.05 * r()) * Math.cos(angle);
    const turn = (part: number): number => angle - bend * part * part;
    const left = Math.cos(angle) < 0;
    // on the left half the word runs inwards and every letter is turned by 180 degrees
    const chars = left ? [...TEXT].reverse() : [...TEXT];
    let total = -1;
    for (const ch of chars) total += ch === ' ' ? SPACE : 1;
    let q = 0;
    for (const ch of chars) {
      if (ch === ' ') { q += SPACE; continue; }
      // the letters grow outwards
      const radius = length * Math.pow(INNER, 1 - q / total);
      const part = radius / length;
      const sx = (radius * 0.06) / GLYPH_W;
      const sy = (radius * 0.128) / GLYPH_H;
      const at = turn(part);
      const dx = Math.cos(at), dy = Math.sin(at);
      // the letter leans with the curve of the ray
      const lean = angle - 3 * bend * part * part;
      const ux = (left ? -1 : 1) * Math.cos(lean), uy = (left ? -1 : 1) * Math.sin(lean);
      const weight = 0.45 + 0.55 * part;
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
            data.push(px, py, x, y, arc, next, weight, 1 + sag * part * part);
            arc = next;
          }
          px = x;
          py = y;
        }
      }
      q += 1;
    }
    // the faint stitched tail, from near the break to just short of the first letter
    const from = 0.1, to = INNER - 0.04, pieces = 6;
    for (let i = 0; i < pieces; i++) {
      const a = from + ((to - from) * i) / pieces;
      const b = from + ((to - from) * (i + 1)) / pieces;
      data.push(
        Math.cos(turn(a)) * a * length, Math.sin(turn(a)) * a * length,
        Math.cos(turn(b)) * b * length, Math.sin(turn(b)) * b * length, a * length, b * length,
        0.05 + 0.22 * (i / pieces), 1 + sag * a * a,
      );
    }
  }
  return new Float32Array(data);
}
