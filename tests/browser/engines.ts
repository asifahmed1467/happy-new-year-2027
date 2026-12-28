// Chromium, Firefox and WebKit at phone and desktop sizes, with no console errors.
import { chromium, firefox, webkit, type Browser } from 'playwright';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { filmTime, frameAt, GPU_ARGS, open, ready, uiState } from './harness';

const ENGINES = {
  chromium: () => chromium.launch({ channel: 'chromium', args: GPU_ARGS }),
  firefox: () => firefox.launch({ timeout: 30_000 }),
  webkit: () => webkit.launch({ timeout: 30_000 }),
};
const SIZES = [{ width: 390, height: 844 }, { width: 1920, height: 1080 }];

export function engineTests(): void {
  for (const [name, launch] of Object.entries(ENGINES)) {
    describe(name, () => {
      let browser: Browser | undefined;
      beforeAll(async () => {
        // an engine that cannot start on this machine is reported as skipped (NOT TESTED), never as passed
        try {
          browser = await launch();
        } catch (e) {
          console.warn(`NOT TESTED: ${name} cannot launch here: ${(e as Error).message.split('\n')[0]}`);
        }
      });
      beforeEach((context) => { if (!browser) context.skip(); });
      afterAll(async () => { await browser?.close(); });

      for (const viewport of SIZES) {
        const label = `${viewport.width}x${viewport.height}`;
        it(`${label}: every scene draws, with no console errors`, async () => {
          const s = await open('/?t=1&paused=1', { viewport }, { browser });
          await ready(s.page);
          const sizes: number[] = [];
          for (const t of [3, 11, 17, 25.5, 31.5, 37, 42.8, 49, 57, 59.8]) sizes.push((await frameAt(s.page, t)).length);
          const info = await s.page.evaluate(() => {
            const gl = document.querySelector('canvas')!.getContext('webgl2')!;
            const ext = gl.getExtension('WEBGL_debug_renderer_info');
            return {
              gpu: ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : String(gl.getParameter(gl.RENDERER)),
              hdr: !!gl.getExtension('EXT_color_buffer_float'), error: gl.getError(),
            };
          });
          console.log(`${name} ${label}: ${info.gpu}, float targets ${info.hdr}`);
          expect(info.error).toBe(0);
          for (const n of sizes) expect(n).toBeGreaterThan(3000);
          expect(s.errors).toEqual([]);
          await s.close();
        });

        it(`${label}: tap to begin plays the film, with no console errors`, async () => {
          const s = await open('/?debug=1', { viewport }, { browser });
          await ready(s.page);
          await s.page.click('.intro-button');
          await s.page.waitForTimeout(5000);
          const { t } = await filmTime(s.page);
          await s.page.waitForTimeout(1000);
          const later = (await filmTime(s.page)).t;
          expect(await uiState(s.page)).toBe('playing');
          const panel = await s.page.locator('.debug').textContent();
          console.log(`${name} ${label} after 5 s: ${panel!.replaceAll('\n', ' | ')}`);
          // a cold audio device may hold the film back at the start; it must then run at speed
          expect(t).toBeGreaterThan(3);
          expect(t).toBeLessThan(6.5);
          expect(later - t).toBeGreaterThan(0.8);
          expect(later - t).toBeLessThan(1.3);
          expect(s.errors).toEqual([]);
          await s.close();
        });
      }
    });
  }
}
