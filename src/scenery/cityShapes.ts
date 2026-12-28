// The two skyline sets as polylines. x in landscape world units, y = height above the waterline.
import { mulberry32, type Rng } from '../core/rng';
import type { StitchLine, Vec3 } from '../gl/stitch';

export interface Piece { pts: Vec3[]; w: number }
/** x, y, half width, half height */
export type Win = [number, number, number, number];

export interface Block { lines: Piece[]; windows: Win[] }

const block = (): Block => ({ lines: [], windows: [] });

const poly = (b: Block, pts: [number, number][], w = 1, z = 0): void => {
  b.lines.push({ pts: pts.map(([x, y]): Vec3 => [x, y, z]), w });
};
const rect = (b: Block, x: number, y: number, w: number, h: number, weight = 1): void =>
  poly(b, [[x, y], [x, y + h], [x + w, y + h], [x + w, y]], weight);

/** a pointed or round arch standing on y, spring line at y + h */
function arch(b: Block, cx: number, y: number, hw: number, h: number, weight = 0.8): void {
  const pts: [number, number][] = [[cx - hw, y]];
  for (let i = 0; i <= 10; i++) {
    const a = Math.PI * (1 - i / 10);
    pts.push([cx + Math.cos(a) * hw, y + h + Math.sin(a) * hw]);
  }
  pts.push([cx + hw, y]);
  poly(b, pts, weight);
}

function palm(b: Block, x: number, h: number, lean: number): void {
  const top: [number, number] = [x + lean, h];
  poly(b, [[x, 0.4], [x + lean * 0.25, h * 0.4], [x + lean * 0.6, h * 0.72], top], 0.9);
  for (const [dx, up, drop] of [[-3.8, 0.6, -1.7], [-2.8, 2, 0.2], [-0.6, 2.8, 1.4], [1.6, 2.4, 0.8], [3.6, 1.2, -1.2], [2.6, -0.2, -2.8]]) {
    poly(b, [top, [top[0] + dx * 0.4, h + up * 0.75], [top[0] + dx * 0.75, h + up * 0.8], [top[0] + dx, h + drop]], 0.75);
  }
}

function rooftops(b: Block, x0: number, x1: number, rnd: Rng): void {
  let x = x0;
  while (x < x1 - 3) {
    const w = Math.min(x1 - x, 5 + rnd() * 6);
    const h = 3.5 + rnd() * 7;
    rect(b, x, 0.4, w - 0.5, h);
    poly(b, [[x, h - 0.6], [x + w - 0.5, h - 0.6]], 0.45);
    if (rnd() < 0.55) {
      // water tank on legs
      const tx = x + 0.8 + rnd() * Math.max(0, w - 4);
      poly(b, [[tx + 0.3, h + 0.4], [tx + 0.3, h + 1.5]], 0.6);
      poly(b, [[tx + 1.7, h + 0.4], [tx + 1.7, h + 1.5]], 0.6);
      poly(b, [[tx, h + 1.5], [tx, h + 3], [tx + 0.4, h + 3.4], [tx + 1.6, h + 3.4], [tx + 2, h + 3], [tx + 2, h + 1.5], [tx, h + 1.5]], 0.75);
    }
    for (let wy = 1.9; wy < h - 1.2; wy += 2.1) {
      for (let wx = x + 1.2; wx < x + w - 1.4; wx += 1.7) if (rnd() < 0.34) b.windows.push([wx, wy, 0.34, 0.5]);
    }
    x += w;
  }
}

/** pointed dome with ribs, sitting at (cx, y) */
function dome(b: Block, cx: number, y: number, r: number, h: number): void {
  const profile = (k: number): [number, number][] => Array.from({ length: 15 }, (_, i): [number, number] => {
    const a = (i / 14) * (Math.PI / 2);
    return [cx + Math.cos(a) * r * k * (1 + 0.07 * Math.sin(a * 2)), y + Math.pow(Math.sin(a), 0.92) * h];
  });
  for (const k of [1, -1]) poly(b, profile(k), 1.25);
  for (const k of [0.62, 0.22, -0.22, -0.62]) poly(b, profile(k), 0.5);
  poly(b, [[cx - r, y], [cx + r, y]], 1.2);
  poly(b, [[cx, y + h], [cx, y + h + 2.8]], 1.3);
  poly(b, [[cx - 0.5, y + h + 1], [cx, y + h + 1.5], [cx + 0.5, y + h + 1], [cx, y + h + 0.5], [cx - 0.5, y + h + 1]], 1);
}

/** Ahsan Manzil: broad river stairs, two arcaded storeys, a dome on an octagonal drum. */
export function manzil(): Block {
  const b = block();
  const c = -25;
  // stairs down to the river, narrowing as they climb
  for (let i = 0; i <= 6; i++) {
    const k = i / 6, half = 10 - 4.6 * k;
    poly(b, [[c - half, 0.3 + 4.7 * k], [c + half, 0.3 + 4.7 * k]], 0.65);
  }
  poly(b, [[c - 10, 0.3], [c - 5.4, 5]], 1);
  poly(b, [[c + 10, 0.3], [c + 5.4, 5]], 1);
  // plinth with low vaults
  for (const s of [-1, 1]) {
    poly(b, [[c + s * 7, 5], [c + s * 19, 5]], 1);
    poly(b, [[c + s * 19, 0.5], [c + s * 19, 5]], 0.8);
    for (let i = 0; i < 4; i++) arch(b, c + s * (11.6 + i * 2.1), 0.8, 0.65, 2, 0.45);
  }
  // cornices
  poly(b, [[c - 19, 11], [c + 19, 11]], 1);
  poly(b, [[c - 19, 16.8], [c + 19, 16.8]], 1);
  poly(b, [[c - 19, 17.7], [c + 19, 17.7]], 0.7);
  for (const s of [-1, 1]) {
    poly(b, [[c + s * 19, 5], [c + s * 19, 17.7]], 1);
    // end pavilions
    poly(b, [[c + s * 15.2, 5], [c + s * 15.2, 19]], 0.8);
    poly(b, [[c + s * 19, 17.7], [c + s * 19, 19], [c + s * 15.2, 19]], 0.9);
    poly(b, [[c + s * 18.4, 19], [c + s * 17.1, 20.4], [c + s * 15.8, 19]], 0.9);
    for (let i = 0; i < 6; i++) {
      const x = c + s * (6.5 + i * 2.3);
      arch(b, x, 5.3, 0.8, 3.9);
      arch(b, x, 11.4, 0.8, 3.6);
      b.windows.push([x, 7.3, 0.42, 1.25], [x, 13.2, 0.42, 1.15]);
    }
    // parapet balusters
    for (let i = 0; i < 9; i++) poly(b, [[c + s * (6 + i), 16.8], [c + s * (6 + i), 17.7]], 0.4);
  }
  // central portico with its tall arch
  for (const s of [-1, 1]) {
    poly(b, [[c + s * 5.4, 5], [c + s * 5.4, 19.4]], 1.1);
    poly(b, [[c + s * 4.4, 5], [c + s * 4.4, 17.7]], 0.55);
    arch(b, c + s * 3.1, 5.3, 0.75, 3.9, 0.8);
    arch(b, c + s * 3.1, 11.4, 0.75, 3.6, 0.8);
    b.windows.push([c + s * 3.1, 7.3, 0.4, 1.2], [c + s * 3.1, 13.2, 0.4, 1.1]);
  }
  arch(b, c, 5.2, 1.7, 8.6, 1.1);
  arch(b, c, 5.2, 1.15, 8.2, 0.55);
  b.windows.push([c, 7.6, 0.8, 1.7], [c, 11.6, 0.8, 1.3]);
  poly(b, [[c - 5.4, 19.4], [c + 5.4, 19.4]], 1.1);
  // octagonal drum: three faces seen
  for (const x of [-4.7, -2, 2, 4.7]) poly(b, [[c + x, 19.4], [c + x, 23]], 0.9);
  poly(b, [[c - 5.1, 23], [c + 5.1, 23]], 1.2);
  for (const x of [-3.35, 0, 3.35]) {
    arch(b, c + x, 19.8, 0.55, 1.7, 0.6);
    b.windows.push([c + x, 21, 0.3, 0.7]);
  }
  dome(b, c, 23.2, 4.8, 6.6);
  return b;
}

/** the generic set's simple domed building */
export function domedHouse(): Block {
  const b = block();
  const c = -25;
  rect(b, c - 14, 0.4, 28, 12, 1);
  poly(b, [[c - 15, 13.4], [c + 15, 13.4]], 0.8);
  for (let i = -4; i <= 4; i++) {
    arch(b, c + i * 3, 2, 0.9, 6);
    b.windows.push([c + i * 3, 4.8, 0.5, 1.8]);
  }
  rect(b, c - 5, 13.4, 10, 3.6, 1);
  dome(b, c, 17, 5, 6);
  return b;
}

/** a multi-deck river launch */
function launch(b: Block, x: number, len: number, decks: number, rnd: Rng): void {
  const end = x + len;
  poly(b, [[x - 1.6, 3.6], [x + 0.6, 2.2], [x + 2, 0.5], [end - 1.6, 0.5], [end + 0.2, 2], [end + 0.8, 3]], 1.2);
  poly(b, [[x - 1.6, 3.6], [x + 2, 2.9], [end + 0.8, 3]], 1);
  let y = 3;
  for (let d = 0; d < decks; d++) {
    const x0 = x + 2 + d * 1.1, x1 = end - 0.6 - d * 0.8;
    rect(b, x0, y, x1 - x0, 2.3, 0.85);
    poly(b, [[x0 - 0.9, y + 2.3], [x1 + 0.7, y + 2.3]], 0.9);
    for (let wx = x0 + 0.9; wx < x1 - 0.6; wx += 1.45) if (rnd() < 0.82) b.windows.push([wx, y + 1.2, 0.42, 0.55]);
    y += 2.5;
  }
  // wheelhouse, funnel, mast
  const m = x + len * 0.34;
  rect(b, x + 4.5, y - 0.2, 3.6, 1.8, 0.9);
  poly(b, [[m + 4, y - 0.2], [m + 4.4, y + 2.6], [m + 6, y + 2.6], [m + 6.2, y - 0.2]], 0.9);
  poly(b, [[m, y - 0.2], [m, y + 4.6]], 0.6);
  poly(b, [[x - 1.2, 3.6], [m, y + 4.6], [end - 2, y - 0.2]], 0.28);
  b.windows.push([x + 5.6, y + 0.7, 0.4, 0.45], [x + 7, y + 0.7, 0.4, 0.45]);
}

/** everything except the main landmark */
export function town(): Block {
  const b = block();
  const rnd = mulberry32(1872);
  // the quay
  poly(b, [[-100, 0.35], [-50, 0.35], [-10, 0.35], [46, 0.35], [100, 0.35]], 0.55);
  rooftops(b, -96, -46, rnd);
  palm(b, -62, 14, 1.6);
  palm(b, -49, 11.5, -1.4);
  palm(b, -3.5, 12.5, 1.5);
  rooftops(b, -2, 5, rnd);
  // jetty
  poly(b, [[5, 1.6], [56, 1.6]], 0.7);
  for (let x = 6; x <= 56; x += 5) poly(b, [[x, 0.1], [x, 2.4]], 0.8);
  launch(b, 9, 22, 3, rnd);
  launch(b, 36, 17, 2, rnd);
  rooftops(b, 57, 97, rnd);
  palm(b, 60.5, 13.5, -1.5);
  palm(b, 72, 10.5, 1.2);
  return b;
}

/** plain modern towers far behind (their feet run under the water so no gap can show) */
export function farTowers(): Block {
  const b = block();
  const rnd = mulberry32(64);
  for (let x = -92; x < 92; x += 8 + rnd() * 9) {
    const w = 3.5 + rnd() * 3.5;
    const h = x > -46 && x < -6 ? 8 + rnd() * 6 : 13 + rnd() * 17;
    poly(b, [[x, -1], [x, h], [x + w, h], [x + w, -1]], 0.6 + rnd() * 0.4);
    if (rnd() < 0.5) poly(b, [[x + w / 2, h], [x + w / 2, h + 2 + rnd() * 2]], 0.5);
    for (let y = 3; y < h - 1; y += 2.6) if (rnd() < 0.28) b.windows.push([x + 0.8 + rnd() * (w - 1.6), y, 0.28, 0.3]);
  }
  return b;
}

/** the low row of dotted rooftops behind the tower */
export function dotRoofs(): StitchLine[] {
  const rnd = mulberry32(75);
  const lines: StitchLine[] = [];
  for (let x = -34; x < 34; ) {
    const w = 3 + rnd() * 5;
    const h = 1.6 + rnd() * 3.4;
    const weight = 1 - 0.8 * Math.min(1, Math.abs(x + w / 2) / 34); // fading away from the tower
    lines.push({ pts: [[x, h - 1, 0], [x, h, 0], [x + w - 0.8, h, 0], [x + w - 0.8, h - 1, 0]], weight });
    x += w;
  }
  return lines;
}
