// Single-line stroke paths in a box 100 wide x 140 tall, y pointing down.
// Pure (no DOM), so it runs in tests and in Node.

export const GLYPHS: Record<string, string> = {
  '0': 'M50 4 C18 4 8 36 8 70 C8 104 18 136 50 136 C82 136 92 104 92 70 C92 36 82 4 50 4',
  '1': 'M22 34 L54 6 L54 136',
  '2': 'M12 38 C12 16 28 4 50 4 C74 4 88 18 88 40 C88 72 40 98 10 136 L92 136',
  '3': 'M14 24 C22 10 34 4 50 4 C72 4 86 16 86 36 C86 56 70 66 46 66 C74 66 92 78 92 100 C92 124 74 136 50 136 C30 136 16 128 8 112',
  '4': 'M70 136 L70 4 L8 96 L94 96',
  '5': 'M84 4 L24 4 L18 62 C26 54 38 50 50 50 C76 50 92 68 92 92 C92 118 74 136 48 136 C30 136 16 128 8 114',
  '6': 'M78 12 C46 0 8 34 8 90 C8 118 26 136 50 136 C74 136 92 118 92 94 C92 70 74 54 50 54 C28 54 10 70 8 90',
  '7': 'M8 4 L92 4 C64 44 46 88 40 136',
  '8': 'M50 66 C28 66 16 52 16 36 C16 16 30 4 50 4 C70 4 84 16 84 36 C84 52 72 66 50 66 C24 66 8 80 8 101 C8 122 26 136 50 136 C74 136 92 122 92 101 C92 80 76 66 50 66',
  '9': 'M92 50 C90 70 72 86 50 86 C26 86 8 70 8 46 C8 22 26 4 50 4 C74 4 92 22 92 50 C92 106 54 140 22 128',
  F: 'M88 4 L12 4 L12 136 M12 68 L74 68',
  I: 'M50 4 L50 136 M22 4 L78 4 M22 136 L78 136',
  M: 'M8 136 L8 4 L50 82 L92 4 L92 136',
  O: 'M50 4 C20 4 8 36 8 70 C8 104 20 136 50 136 C80 136 92 104 92 70 C92 36 80 4 50 4',
  S: 'M86 24 C76 10 64 4 50 4 C28 4 12 18 12 36 C12 58 32 64 52 70 C74 76 90 84 90 104 C90 124 72 136 50 136 C32 136 18 128 10 114',
  H: 'M10 4 L10 136 M90 4 L90 136 M10 70 L90 70',
  A: 'M6 136 L50 4 L94 136 M22 88 L78 88',
  P: 'M12 136 L12 4 L52 4 C78 4 92 20 92 40 C92 62 78 76 52 76 L12 76',
  Y: 'M6 4 L50 70 L94 4 M50 70 L50 136',
  N: 'M10 136 L10 4 L90 136 L90 4',
  E: 'M88 4 L12 4 L12 136 L88 136 M12 68 L74 68',
  W: 'M2 4 L27 136 L50 44 L73 136 L98 4',
  R: 'M12 136 L12 4 L52 4 C78 4 92 20 92 40 C92 62 78 76 52 76 L12 76 M50 76 L92 136',
};

export const GLYPH_W = 100;
export const GLYPH_H = 140;
export const LETTER_SPACING = 25;
export const WORD_GAP = 70;

export type Point = [number, number];

/** Parses M / L / C (absolute) into one polyline per sub-path, curves flattened. */
export function glyphStrokes(ch: string, curveSteps = 14): Point[][] {
  const d = GLYPHS[ch];
  if (!d) return [];
  const tokens = d.match(/[MLC]|-?\d+(\.\d+)?/g) ?? [];
  const strokes: Point[][] = [];
  let cur: Point[] = [];
  let cmd = 'M';
  let i = 0;
  const num = (): number => Number(tokens[i++]);
  while (i < tokens.length) {
    if (/[MLC]/.test(tokens[i])) cmd = tokens[i++];
    if (cmd === 'M') {
      cur = [[num(), num()]];
      strokes.push(cur);
    } else if (cmd === 'L') {
      cur.push([num(), num()]);
    } else {
      const [x0, y0] = cur[cur.length - 1];
      const x1 = num(), y1 = num(), x2 = num(), y2 = num(), x3 = num(), y3 = num();
      for (let s = 1; s <= curveSteps; s++) {
        const u = s / curveSteps, w = 1 - u;
        cur.push([
          w * w * w * x0 + 3 * w * w * u * x1 + 3 * w * u * u * x2 + u * u * u * x3,
          w * w * w * y0 + 3 * w * w * u * y1 + 3 * w * u * u * y2 + u * u * u * y3,
        ]);
      }
    }
  }
  return strokes;
}

export interface TextStrokes {
  /** polylines in glyph units, x from 0 to width, y down from 0 to 140 */
  strokes: Point[][];
  width: number;
}

export function textStrokes(text: string, curveSteps = 14): TextStrokes {
  const strokes: Point[][] = [];
  let x = 0;
  for (const ch of text) {
    if (ch === ' ') { x += WORD_GAP - LETTER_SPACING; continue; }
    for (const s of glyphStrokes(ch, curveSteps)) strokes.push(s.map(([px, py]): Point => [px + x, py]));
    x += GLYPH_W + LETTER_SPACING;
  }
  return { strokes, width: Math.max(0, x - LETTER_SPACING) };
}

/** `count` points evenly spaced by arc length over all strokes. */
export function sampleStrokes(strokes: Point[][], count: number): Point[] {
  const seg: [Point, Point, number][] = [];
  let total = 0;
  for (const s of strokes) {
    for (let i = 1; i < s.length; i++) {
      const len = Math.hypot(s[i][0] - s[i - 1][0], s[i][1] - s[i - 1][1]);
      seg.push([s[i - 1], s[i], len]);
      total += len;
    }
  }
  const out: Point[] = [];
  let k = 0, before = 0;
  for (let i = 0; i < count; i++) {
    const want = ((i + 0.5) / count) * total;
    while (k < seg.length - 1 && before + seg[k][2] < want) before += seg[k++][2];
    const [a, b, len] = seg[k];
    const u = len > 0 ? (want - before) / len : 0;
    out.push([a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u]);
  }
  return out;
}
