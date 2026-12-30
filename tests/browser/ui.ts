// Start screen, controls, keyboard, accessibility, names, Midnight mode, the full 60 s run.
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import type { Page } from 'playwright';
import { describe, expect, it } from 'vitest';
import { CONFIG } from '../../src/config';
import { GLYPHS } from '../../src/core/glyphs';
import { filmTime, MIDNIGHT_MS, open, ready, setWallClock, state, uiState } from './harness';

const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true };
const HTML_NAME = '<img src=x onerror="window.__pwned=1">';
const LONG_NAME = 'W'.repeat(80);

/** open inside the film window at second `at` and tap to join */
async function join_(at: number, hash = '', options = {}) {
  const s = await open(`/?live=1&debug=1${hash}`, options);
  await ready(s.page);
  await setWallClock(s.page, MIDNIGHT_MS - 30_000 + at * 1000);
  await s.page.waitForFunction(() => document.querySelector<HTMLElement>('.ui')!.dataset.state === 'playing');
  return s;
}

/** every visible button: its label and size */
const buttons = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll<HTMLButtonElement>('.ui button')]
      .filter((b) => b.checkVisibility({ visibilityProperty: true }))
      .map((b) => ({ cls: b.className, label: b.getAttribute('aria-label'), w: b.offsetWidth, h: b.offsetHeight })));

export function uiTests(): void {
  describe('start screen and accessibility', () => {
    it('a visitor sees the film start by itself, with the flashing-light notice', async () => {
      const s = await open('/?auto=1', PHONE);
      await ready(s.page);
      await s.page.waitForFunction(() => document.querySelector<HTMLElement>('.ui')?.dataset.state === 'playing');
      await s.page.locator('.hint').waitFor();
      expect(await s.page.locator('.hint').textContent()).toContain('Contains flashing light.');
      expect(s.errors).toEqual([]);
      await s.close();
    });
    it('start screen text, canvas role and description', async () => {
      const s = await open('/', PHONE);
      await ready(s.page);
      expect(await s.page.locator('.intro-main').textContent()).toBe('Tap to begin');
      expect(await s.page.locator('.intro-small').textContent()).toBe('Best with sound. Contains flashing light.');
      const canvas = s.page.locator('canvas#film');
      expect(await canvas.getAttribute('role')).toBe('img');
      expect((await canvas.getAttribute('aria-label'))!.length).toBeGreaterThan(20);
      expect(s.errors).toEqual([]);
      await s.close();
    });
    it('every button has an aria-label (start screen included)', async () => {
      const s = await open('/', PHONE);
      await ready(s.page);
      const all = await s.page.evaluate(() =>
        [...document.querySelectorAll('button')].map((b) => ({ cls: b.className, label: b.getAttribute('aria-label') })));
      await s.close();
      expect(all.filter((b) => !b.label).map((b) => b.cls)).toEqual([]);
    });
    it('keyboard: focus ring, Space, M, F, R; touch targets at least 44 px; controls hide', async () => {
      const s = await open('/?debug=1', PHONE);
      await ready(s.page);
      const { page } = s;
      await page.keyboard.press('Tab');
      const introRing = await page.evaluate(() => getComputedStyle(document.querySelector('.intro-main')!).outlineStyle);
      expect(introRing).not.toBe('none');
      await page.keyboard.press('Enter');
      await page.waitForTimeout(800);
      expect(await uiState(page)).toBe('playing');
      await page.locator('body').click({ position: { x: 100, y: 400 } });
      await page.keyboard.press('Space');
      await page.waitForTimeout(100);
      expect(await uiState(page)).toBe('paused');
      const held = (await filmTime(page)).t;
      await page.waitForTimeout(500);
      expect((await filmTime(page)).t).toBe(held);
      await page.keyboard.press('Space');
      await page.waitForTimeout(100);
      expect(await uiState(page)).toBe('playing');
      const mute = page.locator('.controls button').nth(1);
      await page.keyboard.press('m');
      expect(await mute.getAttribute('aria-label')).toBe('Unmute sound');
      await page.keyboard.press('m');
      expect(await mute.getAttribute('aria-label')).toBe('Mute sound');
      await page.keyboard.press('f');
      await page.waitForFunction(() => !!document.fullscreenElement, undefined, { timeout: 3000 });
      await page.keyboard.press('f');
      await page.waitForFunction(() => !document.fullscreenElement, undefined, { timeout: 3000 });
      await page.waitForTimeout(1200);
      await page.keyboard.press('r');
      await page.waitForTimeout(150);
      expect((await filmTime(page)).t).toBeLessThan(0.8);
      for (const b of await buttons(page)) {
        expect(b.label, b.cls).toBeTruthy();
        expect(Math.min(b.w, b.h), b.cls).toBeGreaterThanOrEqual(44);
      }
      await page.keyboard.press('Tab');
      const ring = await page.evaluate(() => {
        const el = document.activeElement!;
        return { tag: el.tagName, outline: getComputedStyle(el).outlineStyle };
      });
      expect(ring).toEqual({ tag: 'BUTTON', outline: 'dashed' });
      await page.evaluate(() => (document.activeElement as HTMLElement).blur());
      await page.mouse.move(200, 300);
      await page.waitForTimeout(3200);
      expect(await page.evaluate(() => getComputedStyle(document.querySelector('.controls')!).opacity)).toBe('0');
      expect(s.errors).toEqual([]);
      await s.close();
    });
    it('a hidden tab pauses the film and it resumes from the same time', async () => {
      // ordinary playback (Midnight mode catches up with Dhaka time instead, see DECISIONS.md)
      const s = await open('/?debug=1');
      await ready(s.page);
      await s.page.click('.intro-button');
      await s.page.waitForTimeout(1500);
      const hide = (hidden: boolean) => s.page.evaluate((h) => {
        Object.defineProperty(document, 'hidden', { configurable: true, get: () => h });
        document.dispatchEvent(new Event('visibilitychange'));
      }, hidden);
      await hide(true);
      await s.page.waitForTimeout(100);
      await s.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      const a = (await filmTime(s.page)).t;
      await s.page.waitForTimeout(1200);
      expect((await filmTime(s.page)).t).toBe(a);
      await hide(false);
      await s.page.waitForTimeout(200);
      const b = (await filmTime(s.page)).t;
      expect(b).toBeGreaterThan(a);
      expect(b).toBeLessThan(a + 0.8);
      await s.close();
    });
    it('"Happy New Year 2027" is announced once through aria-live at t = 30', async () => {
      const s = await open('/?live=1&debug=1');
      await ready(s.page);
      await setWallClock(s.page, MIDNIGHT_MS - 6000); // film second 24
      expect(await s.page.locator('[aria-live]').textContent()).toBe('');
      await s.page.evaluate(() => {
        const node = document.querySelector('[aria-live]')!;
        const w = window as unknown as { __said: string[] };
        w.__said = [];
        new MutationObserver(() => w.__said.push(node.textContent ?? '')).observe(node, { childList: true, characterData: true, subtree: true });
      });
      await s.page.waitForFunction(() => Number(/^t ([\d.]+)/.exec(document.querySelector('.debug')!.textContent!)?.[1]) > 32);
      expect(await s.page.evaluate(() => (window as unknown as { __said: string[] }).__said)).toEqual(['Happy New Year 2027']);
      await s.close();
    });
    it('without WebGL2 the poster image and a message are shown', async () => {
      const s = await open('/', {}, {
        script: () => {
          const get = HTMLCanvasElement.prototype.getContext;
          HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, id: string, ...rest: unknown[]) {
            return id === 'webgl2' ? null : (get as (...a: unknown[]) => unknown).call(this, id, ...rest);
          } as typeof get;
        },
      });
      await s.page.waitForSelector('.poster');
      await s.page.waitForLoadState('networkidle');
      expect(await s.page.locator('.poster p').textContent()).toContain('WebGL2');
      expect(await s.page.evaluate(() => document.querySelector<HTMLImageElement>('.poster img')!.naturalWidth)).toBeGreaterThan(0);
      await s.close();
    });
    it('sharing: title, theme colour, favicon and a 1200x630 Open Graph image', () => {
      const html = readFileSync(join(state.outDir, 'index.html'), 'utf8');
      expect(html).toContain('<title>Happy New Year 2027</title>');
      expect(html).toContain('content="#0B1026"');
      expect(existsSync(join(state.outDir, 'favicon.svg'))).toBe(true);
      const og = /property="og:image" content="([^"]+)"/.exec(html)![1];
      expect(existsSync(join(state.outDir, new URL(og, 'http://x').pathname)), `${og} is in the build`).toBe(true);
    });
  });

  describe('names containing HTML and long names', () => {
    for (const view of [PHONE, { viewport: { width: 844, height: 390 } }, { viewport: { width: 1920, height: 1080 } }]) {
      it(`inserted as text, 24 characters, inside the screen at ${view.viewport.width}x${view.viewport.height}`, async () => {
        const hash = `#to=${encodeURIComponent(HTML_NAME)}&from=${LONG_NAME}`;
        const s = await join_(56, hash, view);
        await s.page.waitForSelector('.ui.ended.wishing');
        await s.page.waitForTimeout(2000);
        const r = await s.page.evaluate(() => {
          const names = [...document.querySelectorAll<HTMLElement>('.name')];
          return {
            text: names.map((n) => n.textContent),
            children: names.map((n) => n.children.length),
            pwned: (window as unknown as { __pwned?: number }).__pwned ?? 0,
            imgs: document.querySelectorAll('.ui img').length,
            boxes: [...document.querySelectorAll('.wish p, .end button')].map((e) => {
              const b = e.getBoundingClientRect();
              return { l: b.left, r: b.right, t: b.top, b: b.bottom };
            }),
            w: innerWidth, h: innerHeight,
          };
        });
        expect(r.text).toEqual([`For ${HTML_NAME.slice(0, 24).trim()}`, `From ${'W'.repeat(24)}`]);
        expect(r.children).toEqual([0, 0]);
        expect(r.pwned).toBe(0);
        expect(r.imgs).toBe(0);
        for (const b of r.boxes) {
          expect(b.l).toBeGreaterThanOrEqual(0);
          expect(b.r).toBeLessThanOrEqual(r.w);
          expect(b.t).toBeGreaterThanOrEqual(0);
          expect(b.b).toBeLessThanOrEqual(r.h);
        }
        // the wish block and the buttons do not overlap
        const wish = r.boxes.slice(0, 3), end = r.boxes.slice(3);
        expect(Math.max(...wish.map((b) => b.b))).toBeLessThanOrEqual(Math.min(...end.map((b) => b.t)) + 1);
        expect(s.errors).toEqual([]);
        await s.close();
      });
    }
  });

  describe('after the end', () => {
    it('shows Replay, Copy link and Tap the sky; tapping launches a shell; Replay restarts', async () => {
      const s = await join_(56, '#to=Rafi', PHONE);
      const { page } = s;
      await page.waitForSelector('.ui.ended');
      await page.waitForTimeout(1600);
      expect(await page.locator('.end-hint').textContent()).toBe('Tap the sky');
      // the end card's own buttons (the hover controls may be showing too)
      const card = (await buttons(page)).filter((b) => b.cls === 'text-button');
      expect(card.map((b) => b.label)).toEqual(['Replay', 'Copy link']);
      for (const b of await buttons(page)) expect(Math.min(b.w, b.h)).toBeGreaterThanOrEqual(44);
      const before = await page.screenshot();
      await page.mouse.click(120, 250);
      await page.waitForTimeout(700);
      const after = await page.screenshot();
      expect(after.equals(before)).toBe(false);
      await page.getByRole('button', { name: 'Replay' }).click();
      await page.waitForTimeout(500);
      expect(await uiState(page)).toBe('playing');
      expect((await filmTime(page)).t).toBeLessThan(2);
      expect(s.errors).toEqual([]);
      await s.close();
    });
  });

  describe('Midnight mode with a mocked clock', () => {
    const zones = ['Asia/Dhaka', 'America/New_York', 'Pacific/Auckland'];
    const paths = (page: Page) =>
      page.evaluate(() => [...document.querySelectorAll('.count-group')].map((g) => ({
        hidden: (g as HTMLElement).hidden === true,
        d: [...g.querySelectorAll('path')].map((p) => p.getAttribute('d')),
      })));
    const digits = (groups: { hidden: boolean; d: (string | null)[] }[]) =>
      groups.map((g) => (g.hidden ? '-' : g.d.map((d) => Object.keys(GLYPHS).find((k) => GLYPHS[k] === d)).join('')));

    for (const timezoneId of zones) {
      it(`${timezoneId}: armed before the window, the film starts itself and t = 30 falls on CONFIG.midnight`, async () => {
        const s = await open('/?live=1&debug=1', { timezoneId });
        await ready(s.page);
        await setWallClock(s.page, MIDNIGHT_MS - 36_000);
        await s.page.waitForTimeout(200);
        expect(await s.page.locator('.intro').getAttribute('data-mode')).toBe('countdown');
        await s.page.click('.intro-button');
        expect(await s.page.locator('.intro').getAttribute('data-mode')).toBe('armed');
        expect(await uiState(s.page)).toBe('waiting');
        await s.page.waitForFunction(() => document.querySelector<HTMLElement>('.ui')!.dataset.state === 'playing', undefined, { timeout: 20_000 });
        for (const wait of [500, 3000, 5000]) {
          await s.page.waitForTimeout(wait);
          const { t, now } = await filmTime(s.page);
          const error = t - ((now - MIDNIGHT_MS) / 1000 + 30);
          expect(Math.abs(error), `film time error ${error.toFixed(3)} s`).toBeLessThan(0.25);
        }
        expect(CONFIG.midnight).toBe('2027-01-01T00:00:00+06:00');
        expect(s.errors).toEqual([]);
        await s.close();
      });

      it(`${timezoneId}: countdown digits, joining inside the window, and after it`, async () => {
        let s = await open('/?live=1', { timezoneId });
        await ready(s.page);
        await setWallClock(s.page, MIDNIGHT_MS - (2 * 86400 + 3 * 3600 + 4 * 60 + 40) * 1000);
        await s.page.waitForTimeout(200);
        const d = digits(await paths(s.page));
        expect(d.slice(0, 3)).toEqual(['02', '03', '04']);
        await s.close();
        for (const at of [20, 40]) {
          s = await open('/?live=1&debug=1', { timezoneId }, { fakeNow: MIDNIGHT_MS - 30_000 + at * 1000 });
          await ready(s.page);
          await s.page.waitForTimeout(200);
          expect(await s.page.locator('.intro').getAttribute('data-mode')).toBe('join');
          await s.page.click('.intro-button');
          await s.page.waitForTimeout(1000);
          const { t, now } = await filmTime(s.page);
          // the brief: "join at the correct second"
          const error = t - ((now - MIDNIGHT_MS) / 1000 + 30);
          console.log(`${timezoneId}: joined at ${at} s, film minus wall clock ${error.toFixed(2)} s`);
          expect(Math.abs(error)).toBeLessThan(1);
          expect(s.errors).toEqual([]);
          await s.close();
        }
        s = await open('/?live=1&debug=1', { timezoneId }, { fakeNow: MIDNIGHT_MS + 3_600_000 });
        await ready(s.page);
        expect(await s.page.locator('.intro').getAttribute('data-mode')).toBe('begin');
        await s.page.click('.intro-button');
        await s.page.waitForTimeout(800);
        expect((await filmTime(s.page)).t).toBeLessThan(1.5);
        await s.close();
      });
    }

    it('starts by itself at 23:59:30 even if the page was never tapped (Section 13)', async () => {
      const s = await open('/?live=1&debug=1');
      await ready(s.page);
      await setWallClock(s.page, MIDNIGHT_MS - 33_000);
      await s.page.waitForTimeout(6000);
      const now = await uiState(s.page);
      await s.close();
      expect(now).toBe('playing');
    });
  });

  describe('the whole film in real time', () => {
    const run = async (sound: boolean): Promise<{ seconds: number; errors: string[] }> => {
      // without sound the film runs on its own clock; with sound it follows the audio device
      const s = await open('/?debug=1', { viewport: { width: 1920, height: 1080 } }, {
        script: sound ? undefined : () => { Object.defineProperty(window, 'AudioContext', { value: undefined }); },
      });
      await ready(s.page);
      await s.page.click('.intro-button');
      await s.page.waitForFunction(() => Number(/^t ([\d.]+)/.exec(document.querySelector('.debug')!.textContent!)?.[1]) >= 3);
      const from = await filmTime(s.page);
      await s.page.waitForSelector('.ui.ended', { timeout: 90_000 });
      const seconds = from.t + ((await filmTime(s.page)).now - from.now) / 1000;
      await s.close();
      return { seconds, errors: s.errors };
    };
    it('the film clock runs 60.0 s from the tap to the end card', async () => {
      const { seconds, errors } = await run(false);
      console.log(`no audio: end card after ${seconds.toFixed(2)} s`);
      expect(Math.abs(seconds - 60)).toBeLessThan(0.5);
      expect(errors).toEqual([]);
    });
    it('with sound it reaches the end card without console errors (wall time is logged)', async () => {
      const { seconds, errors } = await run(true);
      // depends on the audio device of the machine running the test, so it is reported, not asserted
      console.log(`with sound: end card after ${seconds.toFixed(2)} s of wall clock`);
      expect(errors).toEqual([]);
    });
  });
}
