// Turns glyph strokes into stitch lines (object space: glyph units, centred, y up).
import { textStrokes, type Point } from '../core/glyphs';
import type { StitchLine } from '../gl/stitch';

export interface Block { strokes: Point[][]; width: number }

/** one line of text, centred on (0, dy), y pointing up */
export function block(text: string, dy = 0): Block {
  const t = textStrokes(text);
  return {
    width: t.width,
    strokes: t.strokes.map((s) => s.map(([x, y]): Point => [x - t.width / 2, 70 - y + dy])),
  };
}

/** a parallel copy of a polyline, `d` units to its left, mitred at the corners */
export function offset(s: Point[], d: number): Point[] {
  const normal = (a: Point, b: Point): Point => {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [-(b[1] - a[1]) / len, (b[0] - a[0]) / len];
  };
  return s.map(([x, y], i): Point => {
    const p = i > 0 ? normal(s[i - 1], s[i]) : normal(s[i], s[i + 1]);
    const q = i < s.length - 1 ? normal(s[i], s[i + 1]) : p;
    // the bisector, lengthened so that both edges stay `d` away; very sharp corners are blunted
    const k = d / Math.max(1 + p[0] * q[0] + p[1] * q[1], 0.95);
    return [x + (p[0] + q[0]) * k, y + (p[1] + q[1]) * k];
  });
}

function length(s: Point[]): number {
  let l = 0;
  for (let i = 1; i < s.length; i++) l += Math.hypot(s[i][0] - s[i - 1][0], s[i][1] - s[i - 1][1]);
  return l;
}

/**
 * Threads along the strokes (one per offset), sewn stroke after stroke during `sew`
 * and unpicked from the last stroke back during `unpick`.
 */
export function stitched(
  strokes: Point[][], sew: [number, number], unpick?: [number, number], offsets: number[] = [0], weight = 1,
): StitchLine[] {
  const lens = strokes.map(length);
  const total = lens.reduce((a, b) => a + b, 0);
  const lines: StitchLine[] = [];
  let before = 0;
  strokes.forEach((s, i) => {
    const a = before / total;
    before += lens[i];
    const b = before / total;
    const sewn: [number, number] = [sew[0] + a * (sew[1] - sew[0]), sew[0] + b * (sew[1] - sew[0])];
    const un: [number, number] | undefined = unpick && [
      unpick[0] + (1 - b) * (unpick[1] - unpick[0]), unpick[0] + (1 - a) * (unpick[1] - unpick[0]),
    ];
    for (const d of offsets) {
      const pts = (d === 0 ? s : offset(s, d)).map(([x, y]): [number, number, number] => [x, y, 0]);
      lines.push({ pts, sew: sewn, unpick: un, weight });
    }
  });
  return lines;
}
