// The whole show as data. Changing the show means editing these tables.
import type { CometCue, PresetName, ShellCue, ThreadName } from '../core/contracts';
import { mulberry32 } from '../core/rng';

type Row = [t: number, preset: PresetName, thread: ThreadName, x: number, y: number, rocket?: boolean];

const COUNTDOWN: Row[] = Array.from({ length: 10 }, (_, i): Row => [
  20 + i, 'count', i % 2 ? 'vermilion' : 'marigold', i % 2 ? 38 : -38, 10 + ((i * 7) % 11),
]);

const SHOW: Row[] = [
  [30.0, 'willowHero', 'marigold', 0, 11],
  [31.8, 'willowSide', 'silver', -46, 10],
  [32.6, 'willowSide', 'silver', 46, 10],
  [34.0, 'willowSide', 'marigold', 0, 22],
  [35.3, 'alponaBig', 'rice', 0, 6],
  [36.3, 'alponaSmall', 'vermilion', -44, 12],
  [36.9, 'alponaSmall', 'vermilion', 44, 12],
  [37.9, 'alponaBig', 'vermilion', 0, 8],
  [37.9, 'pistil', 'marigold', 0, 8, false],
  [42.0, 'wordBurst', 'marigold', -38, 9],
  [43.2, 'wordBurst', 'pink', 38, 11],
  [44.3, 'peony', 'green', -36, 14],
  [44.3, 'pistil', 'marigold', -36, 14, false],
  [45.0, 'jonaki', 'silver', 36, 16],
  [45.7, 'crossette', 'teal', -30, 20],
  [51.0, 'willowHero', 'marigold', -40, 16],
  [51.0, 'willowHero', 'marigold', 0, 16],
  [51.0, 'willowHero', 'marigold', 40, 16],
];

/** 47.0 - 50.6 every 0.4 s: seeded, never the same preset twice in a row, never within 22 units of the last */
function finale(): Row[] {
  const rnd = mulberry32(2027);
  const presets: PresetName[] = ['peony', 'palm', 'ringed', 'crossette', 'jonaki', 'alponaSmall'];
  const threads: ThreadName[] = ['marigold', 'pink', 'green', 'teal', 'vermilion', 'silver', 'rice'];
  const rows: Row[] = [];
  let lastPreset = -1;
  let lastThread = -1;
  let lastX = 0;
  for (let i = 0; i <= 9; i++) {
    let p = Math.floor(rnd() * presets.length);
    if (p === lastPreset) p = (p + 1) % presets.length;
    // walk the palette so that every thread colour appears
    const c = (lastThread + 1 + Math.floor(rnd() * 2)) % threads.length;
    let x = -52 + rnd() * 104;
    if (Math.abs(x - lastX) < 22) x = lastX > 0 ? lastX - 22 - rnd() * 24 : lastX + 22 + rnd() * 24;
    rows.push([Math.round((47 + i * 0.4) * 10) / 10, presets[p], threads[c], x, 4 + rnd() * 20]);
    lastPreset = p;
    lastThread = c;
    lastX = x;
  }
  return rows;
}

export const SHELLS: readonly ShellCue[] = [...COUNTDOWN, ...SHOW, ...finale()]
  .sort((a, b) => a[0] - b[0])
  .map(([t, preset, thread, x, y, rocket], i): ShellCue => ({ t, preset, thread, x, y, rocket, seed: 1000 + i * 37 }));

export const COMETS: readonly CometCue[] = Array.from({ length: 8 }, (_, i): CometCue => ({
  t: 47 + i * 0.5, boat: i % 3, thread: 'marigold', seed: 5000 + i * 11,
}));
