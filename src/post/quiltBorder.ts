// The hand-stitched border of the kantha: vines, fish, lotus, paisley, the knot and the cut thread.
// Built once per orientation as a list of single stitches. Each stitch hangs from an anchor
// (a side and a fraction along it), so the motifs keep their shape at any aspect ratio.
import { THREADS, type Rgb } from '../core/colors';
import { mulberry32, type Rng } from '../core/rng';

/** floats per stitch: anchor(side, u, lane, kind), ends(ax, ay, bx, by), colour(rgb, width), time(on, off) */
export const STITCH_FLOATS = 14;

/** lanes: 0 = middle of the border band, 1 = around the picture, 2 = the cloth's hem, 3 = the knot */
type P = [number, number];

const VERMILION = THREADS.vermilion.main;
const MARIGOLD = THREADS.marigold.main;
const GREEN = THREADS.green.main;
const WHITE = THREADS.rice.main;
const SILVER = THREADS.silver.main;

interface Pen {
  side: number; u: number; lane: number; kind: number; on: number; off: number;
  /** motif transform: offset, mirror, scale */
  x: number; y: number; flip: number; k: number;
}

function builder(data: number[], r: Rng) {
  const pen: Pen = { side: 0, u: 0, lane: 0, kind: 0, on: 0, off: 1e9, x: 0, y: 0, flip: 1, k: 1 };
  const map = (p: P): P => [pen.x + p[0] * pen.k * pen.flip, pen.y + p[1] * pen.k];
  const jit = (v: number): number => (r() - 0.5) * v;

  /** one stitch from a to b, never perfectly placed */
  function stitch(a: P, b: P, c: Rgb, w: number): void {
    const A = map(a), B = map(b);
    const s = 0.86 + 0.2 * r(); // light catches every thread a little differently
    data.push(
      pen.side, pen.u, pen.lane, pen.kind,
      A[0] + jit(1.3), A[1] + jit(1.3), B[0] + jit(1.3), B[1] + jit(1.3),
      c[0] * s, c[1] * s, c[2] * s, w * (0.92 + 0.16 * r()),
      pen.on, pen.off,
    );
  }

  /** running stitch along a polyline */
  function run(pts: P[], c: Rgb, w: number, len: number, gap: number): void {
    let total = 0;
    const acc = [0];
    for (let i = 1; i < pts.length; i++) {
      total += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
      acc.push(total);
    }
    const n = Math.max(1, Math.round(total / (len + gap)));
    const step = total / n;
    const at = (d: number): P => {
      let i = 1;
      while (i < pts.length - 1 && acc[i] < d) i++;
      const f = (d - acc[i - 1]) / (acc[i] - acc[i - 1] || 1);
      return [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * f, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * f];
    };
    const dash = (step * len) / (len + gap);
    for (let i = 0; i < n; i++) {
      const s = i * step + jit(gap * 0.6);
      stitch(at(Math.max(0, s)), at(Math.min(total, s + dash)), c, w);
    }
  }

  /** satin fill of a pointed petal from `base` to `tip`, `half` wide at the belly */
  function petal(base: P, tip: P, half: number, fill: Rgb, edge: Rgb | null, bend = 0): void {
    const dx = tip[0] - base[0], dy = tip[1] - base[1];
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len, ny = dx / len;
    const at = (s: number, side: number): P => {
      const wide = half * Math.sin(Math.PI * Math.pow(s, 0.8)) * side + bend * Math.sin(Math.PI * s);
      return [base[0] + dx * s + nx * wide, base[1] + dy * s + ny * wide];
    };
    const rows = Math.max(3, Math.round(len / 5));
    for (let i = 1; i < rows; i++) {
      const s = i / rows;
      stitch(at(Math.max(0, s - 0.07), 0.9), at(Math.min(1, s + 0.05), 0.08), fill, 4.4);
      stitch(at(Math.max(0, s - 0.07), -0.9), at(Math.min(1, s + 0.05), -0.08), fill, 4.4);
    }
    if (edge) {
      for (const side of [1, -1]) run(Array.from({ length: 13 }, (_, i) => at(i / 12, side)), edge, 3.4, 9, 2.5);
    }
  }

  const arc = (cx: number, cy: number, rx: number, ry: number, from: number, to: number, n = 24): P[] =>
    Array.from({ length: n + 1 }, (_, i): P => {
      const a = from + ((to - from) * i) / n;
      return [cx + Math.cos(a) * rx, cy + Math.sin(a) * ry];
    });

  return { pen, stitch, run, petal, arc };
}

type Builder = ReturnType<typeof builder>;

/** motif space: x along the border, y towards the picture; about 110 x 80 units */
function lotus(g: Builder): void {
  const base: P = [0, -26];
  const petals: [number, number, number, Rgb, Rgb][] = [
    [-52, -6, 9, VERMILION, WHITE], [52, -6, 9, VERMILION, WHITE],
    [-36, 20, 11, VERMILION, WHITE], [36, 20, 11, VERMILION, WHITE],
    [-17, 34, 11, MARIGOLD, VERMILION], [17, 34, 11, MARIGOLD, VERMILION],
    [0, 40, 12, WHITE, VERMILION],
  ];
  for (const [x, y, h, fill, edge] of petals) g.petal(base, [x, y], h, fill, edge);
  g.petal([0, -28], [-38, -38], 7, GREEN, null, 3);
  g.petal([0, -28], [38, -38], 7, GREEN, null, -3);
  g.run(g.arc(0, -30, 46, 10, 0.15, Math.PI - 0.15), GREEN, 4, 9, 3);
}

function fish(g: Builder): void {
  const top = g.arc(0, -18, 56, 40, Math.PI * 0.22, Math.PI * 0.78);
  const bottom = g.arc(0, 18, 56, 40, -Math.PI * 0.22, -Math.PI * 0.78);
  g.run(top, WHITE, 4.6, 11, 2.5);
  g.run(bottom, WHITE, 4.6, 11, 2.5);
  // rows of scales
  for (let i = 0; i < 4; i++) {
    const x = 12 - i * 13;
    const h = 17 - Math.abs(i - 1) * 2.5;
    g.run([[x - 3, h], [x - 10, 0], [x - 3, -h]], i % 2 ? VERMILION : MARIGOLD, 4.6, 8, 2);
    g.run([[x - 8, h - 5], [x - 13, 0], [x - 8, -h + 5]], i % 2 ? MARIGOLD : VERMILION, 3, 5, 2.5);
  }
  g.run(g.arc(24, 0, 9, 19, -Math.PI * 0.5, -Math.PI * 1.5), VERMILION, 4, 8, 2);
  g.run(g.arc(31, 5, 4.5, 4.5, 0, Math.PI * 2), WHITE, 3.4, 5, 1.5);
  g.stitch([30, 5], [32.5, 5], MARIGOLD, 5);
  // tail and fins
  g.petal([-40, 0], [-68, 24], 8, MARIGOLD, VERMILION, -4);
  g.petal([-40, 0], [-68, -24], 8, MARIGOLD, VERMILION, 4);
  g.petal([4, 21], [-16, 36], 5, VERMILION, null, 3);
  g.petal([4, -21], [-16, -34], 5, VERMILION, null, -3);
}

function paisley(g: Builder): void {
  // a teardrop whose tip curls over
  const shape = (k: number): P[] => {
    const pts: P[] = [];
    const seg = (a: P, b: P, c: P, d: P): void => {
      for (let i = 0; i <= 12; i++) {
        const t = i / 12, w = 1 - t;
        const x = w * w * w * a[0] + 3 * w * w * t * b[0] + 3 * w * t * t * c[0] + t * t * t * d[0];
        const y = w * w * w * a[1] + 3 * w * w * t * b[1] + 3 * w * t * t * c[1] + t * t * t * d[1];
        pts.push([-8 + (x + 8) * k, -6 + (y + 6) * k]);
      }
    };
    seg([46, 26], [34, 42], [14, 30], [8, 18]);
    seg([8, 18], [2, 46], [-48, 34], [-48, -6]);
    seg([-48, -6], [-46, -44], [26, -44], [30, -8]);
    seg([30, -8], [33, 10], [34, 24], [46, 26]);
    return pts;
  };
  g.run(shape(1), VERMILION, 5.2, 11, 2.5);
  g.run(shape(0.74), MARIGOLD, 4.2, 9, 3);
  g.run(shape(0.48), WHITE, 3.2, 6, 3);
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    g.petal([-14, -8], [-14 + Math.cos(a) * 11, -8 + Math.sin(a) * 11], 3, i % 2 ? GREEN : VERMILION, null);
  }
  g.petal([-40, -28], [-62, -34], 5, GREEN, null, 4);
}

/** an eight-petalled flower for the four corners */
function rosette(g: Builder): void {
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    g.petal([Math.cos(a) * 9, Math.sin(a) * 9], [Math.cos(a) * 46, Math.sin(a) * 46], 11,
      i % 2 ? VERMILION : MARIGOLD, WHITE);
  }
  g.run(g.arc(0, 0, 8, 8, 0, Math.PI * 2), GREEN, 5, 6, 2);
  g.stitch([-2, 0], [2, 0], WHITE, 6);
}

/** `long` sides are top and bottom in landscape, left and right in portrait */
export function buildBorder(portrait: boolean): Float32Array {
  const data: number[] = [];
  const g = builder(data, mulberry32(portrait ? 911 : 1971));
  const pen = g.pen;
  const short = 1000, long = 1778;
  let motif = 0;
  for (let side = 0; side < 4; side++) {
    const isLong = (side % 2 === 0) !== portrait;
    const length = (isLong ? long : short) * 0.89;
    pen.side = side;

    // the three thread lines that frame the picture and hem the cloth
    const lines: [number, Rgb, number, number, number][] = [
      [1, WHITE, 4.6, 15, 9], [1, MARIGOLD, 3.2, 8, 7], [2, VERMILION, 4.4, 17, 10],
    ];
    lines.forEach(([lane, colour, w, len, gap], k) => {
      pen.lane = lane;
      pen.y = k === 1 ? 7 : 0;
      const n = Math.round(length / (len + gap));
      for (let i = 0; i < n; i++) {
        pen.u = (i + 0.5) / n;
        g.stitch([-len / 2, 0], [len / 2, 0], colour, w);
      }
    });
    pen.lane = 0;
    pen.y = 0;

    // the vine, with a leaf and a bud at every turn
    const slots = isLong ? 5 : 2;
    const waves = slots + 1;
    const clear = 62 / length;
    const wave = (u: number): number => 17 * Math.sin(u * waves * Math.PI * 2);
    const half = 56 / length; // room kept free for a motif
    const taken = (u: number): boolean => {
      for (let m = 1; m <= slots; m++) if (Math.abs(u - m / waves) < half) return true;
      return false;
    };
    const n = Math.round(length / 17);
    for (let i = 0; i <= n; i++) {
      const u = clear + ((1 - 2 * clear) * i) / n;
      if (taken(u)) continue;
      pen.u = u;
      const dy = (wave(u + 6 / length) - wave(u - 6 / length)) / 2;
      const l = 6 / Math.hypot(6, dy);
      pen.y = wave(u);
      g.stitch([-6 * l, -dy * l], [6 * l, dy * l], GREEN, 5);
    }
    const leaves = waves * 4;
    for (let i = 1; i < leaves; i++) {
      const u = i / leaves;
      if (taken(u) || u < clear * 1.6 || u > 1 - clear * 1.6) continue;
      pen.u = u;
      pen.y = wave(u);
      const up = i % 4 < 2 ? -1 : 1;
      g.petal([0, 0], [20, up * 30], 8, GREEN, null, up * 3);
      if (i % 2) {
        g.petal([0, 0], [-13, -up * 19], 5, i % 4 === 1 ? VERMILION : MARIGOLD, null);
        g.stitch([-17, -up * 25], [-15, -up * 22], WHITE, 4);
      }
    }

    // fish, lotus, paisley
    pen.y = 0;
    for (let m = 1; m <= slots; m++) {
      pen.u = m / waves;
      pen.k = 1;
      pen.flip = m * 2 > slots + 1 ? -1 : 1;
      const which = motif++ % 3;
      if (which === 0) lotus(g);
      else if (which === 1) fish(g);
      else paisley(g);
    }
    pen.flip = 1;
    pen.u = 0;
    pen.y = 0;
    rosette(g);
  }
  knot(g, portrait);
  return new Float32Array(data);
}

/** 58.6 - 59.2: the needle ties a knot by the lower right corner and the thread is cut */
function knot(g: Builder, portrait: boolean): void {
  const pen = g.pen;
  pen.side = 0; pen.u = 0; pen.lane = 3; pen.y = 0; pen.x = 0; pen.k = 1.35; pen.flip = 1;
  // local space: origin at the knot, x right, y down; the thread arrives from the picture's corner
  const from: P = portrait ? [40, -28] : [-28, -40];
  const to: P = portrait ? [-30, 26] : [26, 30];
  const thread: P[] = [from, [from[0] * 0.55 + 4, from[1] * 0.35], [8, -1], [0, 0]];
  const loops: P[] = [];
  for (let i = 0; i <= 44; i++) {
    const a = (i / 44) * Math.PI * 4;
    const rr = 11 - 5 * (i / 44);
    loops.push([Math.sin(a) * rr, (Math.cos(a) - 1) * rr * 0.7 + 3]);
  }
  const sew = (pts: P[], t0: number, t1: number, c: Rgb, w: number): void => {
    for (let i = 1; i < pts.length; i++) {
      pen.on = t0 + ((t1 - t0) * (i - 1)) / (pts.length - 1);
      g.stitch(pts[i - 1], pts[i], c, w);
    }
  };
  pen.off = 1e9;
  sew(thread, 58.6, 58.72, MARIGOLD, 4.6);
  sew(loops, 58.7, 58.9, MARIGOLD, 4.2);
  pen.on = 58.86;
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4;
    g.stitch([Math.cos(a) * 2, Math.sin(a) * 2], [Math.cos(a) * 6.5, Math.sin(a) * 6.5], i % 3 ? MARIGOLD : WHITE, 5);
  }
  // the tail to the needle, and the needle itself; both leave when the thread is cut
  const mid: P = [to[0] * 0.55, to[1] * 0.25];
  pen.off = 58.96;
  sew([[0, 0], mid, to], 58.74, 58.9, MARIGOLD, 4);
  const d: P = [to[0] / Math.hypot(...to), to[1] / Math.hypot(...to)];
  const tip: P = [to[0] + d[0] * 46, to[1] + d[1] * 46];
  pen.on = 58.74;
  g.stitch(to, tip, SILVER, 4.8);
  g.stitch([to[0] - d[0] * 6 - d[1] * 4, to[1] - d[1] * 6 + d[0] * 4], to, SILVER, 2.6);
  g.stitch([to[0] - d[0] * 6 + d[1] * 4, to[1] - d[1] * 6 - d[0] * 4], to, SILVER, 2.6);
  // the two short ends left after the cut
  pen.on = 58.96;
  pen.off = 1e9;
  g.stitch([0, 0], [mid[0] * 0.6, mid[1] * 0.6 + 2], MARIGOLD, 3.6);
  g.stitch([mid[0] * 0.6, mid[1] * 0.6 + 2], [mid[0] * 0.85, mid[1] * 0.85 + 9], MARIGOLD, 3);
  // the sparkle of the cut
  pen.kind = 1;
  pen.on = 58.86;
  pen.off = 59.2;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.2;
    const far = i % 2 ? 15 : 30;
    g.stitch(
      [mid[0] + Math.cos(a) * 4, mid[1] + Math.sin(a) * 4],
      [mid[0] + Math.cos(a) * far, mid[1] + Math.sin(a) * far], WHITE, i % 2 ? 2.2 : 3.2,
    );
  }
  pen.kind = 0;
}
