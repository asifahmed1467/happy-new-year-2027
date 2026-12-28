// Scenes, cue sheet and the rules of Sections 3, 9, 10 and 14 that are pure data.
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { CONFIG } from '../src/config';
import { DURATION, MIDNIGHT_T, type ShellCue } from '../src/core/contracts';
import { COMETS, SHELLS } from '../src/film/cues';
import { SCENES } from '../src/film/timeline';
import { PRESETS } from '../src/fireworks/presets';

describe('timeline', () => {
  it('nine scenes cover 0 to 60 with no gaps or overlaps', () => {
    expect(DURATION).toBe(60);
    expect(SCENES).toHaveLength(9);
    expect(SCENES[0].start).toBe(0);
    expect(SCENES[8].end).toBe(60);
    for (let i = 0; i < 9; i++) expect(SCENES[i].end).toBeGreaterThan(SCENES[i].start);
    for (let i = 1; i < 9; i++) expect(SCENES[i].start).toBe(SCENES[i - 1].end);
    expect(SCENES.map((s) => s.start)).toEqual([0, 6, 14, 20, 30, 35, 39.5, 47, 52]);
  });
  it('the hero break is at exactly 30.0', () => {
    expect(MIDNIGHT_T).toBe(30);
    const hero = SHELLS.filter((s) => s.preset === 'willowHero' && s.t < 40);
    expect(hero).toHaveLength(1);
    expect(hero[0].t).toBe(30);
  });
  it('config midnight is Dhaka midnight', () => {
    expect(new Date(CONFIG.midnight).toISOString()).toBe('2026-12-31T18:00:00.000Z');
  });
});

describe('cue sheet matches Section 10', () => {
  // Places and some times were retuned after art review (DECISIONS.md), so this checks the
  // choreography the brief describes rather than every number of the table.
  const at = (time: number): ShellCue[] => SHELLS.filter((s) => s.t === time);
  it('midnight willows, alpona, word fireworks and the gold curtain', () => {
    expect(at(30).map((s) => [s.preset, s.thread, s.x])).toEqual([['willowHero', 'marigold', 0]]);
    expect([...at(31.8), ...at(32.6)].map((s) => [s.preset, s.thread, Math.sign(s.x)]))
      .toEqual([['willowSide', 'silver', -1], ['willowSide', 'silver', 1]]);
    expect(at(35.3).map((s) => [s.preset, s.thread])).toEqual([['alponaBig', 'rice']]);
    expect(at(42).map((s) => [s.preset, s.thread, Math.sign(s.x)])).toEqual([['wordBurst', 'marigold', -1]]);
    expect(at(43.2).map((s) => [s.preset, s.thread, Math.sign(s.x)])).toEqual([['wordBurst', 'pink', 1]]);
    const curtain = at(51);
    expect(curtain.length).toBeGreaterThanOrEqual(3);
    expect(curtain.every((s) => s.thread === 'marigold')).toBe(true);
    expect(Math.min(...curtain.map((s) => s.x))).toBeLessThanOrEqual(-40);
    expect(Math.max(...curtain.map((s) => s.x))).toBeGreaterThanOrEqual(40);
  });
  it('countdown: one count shell each second from 20 to 29, alternating colour and side', () => {
    const count = SHELLS.filter((s) => s.preset === 'count');
    expect(count.map((s) => s.t)).toEqual([20, 21, 22, 23, 24, 25, 26, 27, 28, 29]);
    count.forEach((s, i) => {
      expect(s.thread).toBe(i % 2 ? 'vermilion' : 'marigold');
      expect(Math.sign(s.x)).toBe(i % 2 ? 1 : -1);
      expect(s.y).toBeGreaterThanOrEqual(10);
      expect(s.y).toBeLessThanOrEqual(20);
    });
  });
  it('finale: every 0.4 s, no preset twice running, never within 22 units of the previous', () => {
    const f = SHELLS.filter((s) => s.t >= 47 && s.t < 51);
    expect(f.map((s) => s.t)).toEqual([47, 47.4, 47.8, 48.2, 48.6, 49, 49.4, 49.8, 50.2, 50.6]);
    const allowed = ['peony', 'palm', 'ringed', 'crossette', 'jonaki', 'alponaSmall'];
    f.forEach((s, i) => {
      expect(allowed).toContain(s.preset);
      expect(Math.abs(s.x)).toBeLessThanOrEqual(52);
      expect(s.y).toBeGreaterThanOrEqual(4);
      expect(s.y).toBeLessThanOrEqual(26);
      if (i === 0) return;
      expect(s.preset).not.toBe(f[i - 1].preset);
      expect(Math.abs(s.x - f[i - 1].x)).toBeGreaterThanOrEqual(22);
    });
  });
  it('comet fans every 0.5 s from 47.0 to 50.5', () => {
    expect(COMETS.map((c) => c.t)).toEqual([47, 47.5, 48, 48.5, 49, 49.5, 50, 50.5]);
  });
  it('at most three thread colours in the sky at once outside Scenes 7 and 8 (Section 3)', () => {
    const bad: string[] = [];
    for (let k = 0; k <= 600; k++) {
      const t = k / 10;
      if (t >= 39.5 && t < 53) continue; // Scene 8 is still fading out until 53.0 (Section 9)
      // "in the sky": broken and not yet in the last 15% of its life
      const live = SHELLS.filter((s) => t >= s.t && t - s.t < PRESETS[s.preset].life * 0.85 && t < (s.fadeBy ?? Infinity) - 0.3);
      const colours = new Set(live.map((s) => s.thread));
      if (colours.size > 3) bad.push(`t=${t}: ${[...colours].join('+')}`);
    }
    expect(bad).toEqual([]);
  });
});

describe('architecture rules (Sections 5 and 14)', () => {
  const src = fileURLToPath(new URL('../src', import.meta.url));
  const files = readdirSync(src, { recursive: true, encoding: 'utf8' })
    .filter((f) => f.endsWith('.ts'))
    .map((f) => join(src, f));
  const find = (re: RegExp, skip: string[] = []): string[] =>
    files.flatMap((f) => {
      const name = relative(src, f).replaceAll('\\', '/');
      if (skip.includes(name)) return [];
      return readFileSync(f, 'utf8').split('\n')
        .map((line, i) => ({ line: line.replace(/\/\/.*$/, ''), at: `${name}:${i + 1}` }))
        .filter((l) => re.test(l.line)).map((l) => l.at);
    });
  it('time and randomness only come from clock.ts and the seeded generator', () => {
    expect(find(/Math\.random|Date\.now|performance\.now/, ['core/clock.ts'])).toEqual([]);
  });
  it('no TODO and no any', () => {
    expect(find(/\bTODO\b|:\s*any\b|\bas any\b|<any>/)).toEqual([]);
  });
});
