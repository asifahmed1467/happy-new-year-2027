// The whole show as data. Changing the show means editing these tables.
import type { CometCue, PresetName, ShellCue, ThreadName } from '../core/contracts';
import { mulberry32 } from '../core/rng';

type Row = [t: number, preset: PresetName, thread: ThreadName, x: number, y: number, rocket?: boolean, fadeBy?: number];

const COUNTDOWN: Row[] = Array.from({ length: 10 }, (_, i): Row => [
  20 + i, 'count', i % 2 ? 'vermilion' : 'marigold', i % 2 ? 52 : -52, 10 + ((i * 7) % 11),
]);

const SHOW: Row[] = [
  [30.0, 'willowHero', 'marigold', 0, 11],
  [31.8, 'willowSide', 'silver', -39, 10, true, 35.7],
  [32.6, 'willowSide', 'silver', 39, 10, true, 36],
  [34.0, 'willowSide', 'marigold', 0, 22, true, 36.2],
  [35.3, 'alponaBig', 'rice', 0, 6],
  [36.3, 'alponaSmall', 'vermilion', -44, 12],
  [36.9, 'alponaSmall', 'vermilion', 44, 12],
  [37.9, 'alponaBig', 'vermilion', 0, 8, true, 40.1],
  [37.9, 'pistil', 'marigold', 0, 8, false, 40.1],
  [42.0, 'wordBurst', 'marigold', -38, 9],
  [43.2, 'wordBurst', 'pink', 38, 11],
  [45.0, 'jonaki', 'silver', 42, 18],
  [45.9, 'peony', 'green', -36, 14],
  [45.9, 'pistil', 'marigold', -36, 14, false],
  [46.3, 'crossette', 'teal', -42, 8],
  [51.0, 'curtain', 'marigold', -64, 20],
  [51.0, 'curtain', 'marigold', -32, 13],
  [51.0, 'curtain', 'marigold', 0, 23],
  [51.0, 'curtain', 'marigold', 32, 13],
  [51.0, 'curtain', 'marigold', 64, 20],
];

/** 47.0 - 50.6 every 0.4 s: seeded, never the same preset twice in a row, never within 22 units of the last */
function finale(): Row[] {
  const rnd = mulberry32(2027);
  const presets: PresetName[] = ['peony', 'palm', 'ringed', 'crossette', 'jonaki', 'alponaSmall'];
  const threads: ThreadName[] = ['marigold', 'pink', 'green', 'teal', 'vermilion', 'silver', 'rice'];
  const rows: Row[] = [];
  let lastPreset = -1;
  let lastThread = -1;
  const placed: [number, number][] = [];
  for (let i = 0; i <= 9; i++) {
    let p = Math.floor(rnd() * presets.length);
    if (p === lastPreset) p = (p + 1) % presets.length;
    // walk the palette so that every thread colour appears
    const c = (lastThread + 1 + Math.floor(rnd() * 2)) % threads.length;
    // the best of a few seeded spots: far from the last three shells, and never within 22 units of the previous x
    let x = 0;
    let y = 0;
    let best = -1;
    const prev = placed.length ? placed[placed.length - 1][0] : 0;
    for (let k = 0; k < 12; k++) {
      const cx = -42 + rnd() * 84;
      const cy = 11 + rnd() * 15;
      if (placed.length && Math.abs(cx - prev) < 22) continue;
      const room = Math.min(200, ...placed.slice(-3).map(([px, py]) => Math.hypot(cx - px, (cy - py) * 2)));
      if (room > best) { best = room; x = cx; y = cy; }
    }
    if (best < 0) { x = prev > 0 ? prev - 34 : prev + 34; y = 18; }
    rows.push([Math.round((47 + i * 0.4) * 10) / 10, presets[p], threads[c], x, y]);
    lastPreset = p;
    lastThread = c;
    placed.push([x, y]);
  }
  return rows;
}

/** size factors [landscape, portrait] that keep the widest shells inside the frame (tests/framing.test.ts) */
const FIT: Record<string, [number, number]> = {
  '31.8|willowSide': [0.94, 0.76],
  '32.6|willowSide': [0.96, 0.8],
  '36.3|alponaSmall': [1, 0.84],
  '36.9|alponaSmall': [1, 0.82],
  '46.3|crossette': [1, 0.7],
  '47.4|ringed': [1, 0.88],
  '48.6|crossette': [0.78, 1],
  '50.2|ringed': [1, 0.86],
};

export const SHELLS: readonly ShellCue[] = [...COUNTDOWN, ...SHOW, ...finale()]
  .sort((a, b) => a[0] - b[0])
  .map(([t, preset, thread, x, y, rocket, fadeBy], i): ShellCue => ({
    t, preset, thread, x, y, rocket, fadeBy, seed: 1000 + i * 37,
    fit: FIT[`${t}|${preset}`]?.[0], fitPortrait: FIT[`${t}|${preset}`]?.[1],
  }));

export const COMETS: readonly CometCue[] = Array.from({ length: 8 }, (_, i): CometCue => ({
  t: 47 + i * 0.5, boat: i % 3, thread: 'marigold', seed: 5000 + i * 11,
}));
