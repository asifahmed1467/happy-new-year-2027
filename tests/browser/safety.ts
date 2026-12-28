// Flash safety (t = 28 to 53, every frame) and reduced motion.
import { describe, expect, it } from 'vitest';
import { open, ready } from './harness';

/** WCAG 2.3.1: a flash is a change of 10% or more in relative luminance */
const WCAG = 0.1;
/** stricter, for the average of the whole frame: a night sky jumping by 2% reads as a flash */
const WHOLE = 0.02;
const FPS = 60;
const FROM = 28;
const TO = 53;

/** times of the rises of at least `size`, each needing a fall of half that before the next counts */
function rises(series: number[], size: number): number[] {
  const out: number[] = [];
  let low = series[0];
  let high = series[0];
  let armed = true;
  series.forEach((v, i) => {
    if (armed) {
      low = Math.min(low, v);
      if (v - low >= size) { out.push(FROM + i / FPS); armed = false; high = v; }
    } else {
      high = Math.max(high, v);
      if (high - v >= size / 2) { armed = true; low = v; }
    }
  });
  return out;
}
const worstSecond = (times: number[]): { n: number; at: number } =>
  times.reduce((best, t) => {
    const n = times.filter((u) => u >= t && u < t + 1).length;
    return n > best.n ? { n, at: +t.toFixed(2) } : best;
  }, { n: 0, at: 0 });

export function safetyTests(): void {
  describe('flash safety, t = 28 to 53', () => {
    for (const v of [
      { name: 'landscape', width: 480, height: 270, quality: 'high' },
      { name: 'portrait', width: 270, height: 480, quality: 'high' },
      { name: 'landscape ultra (all stars)', width: 640, height: 360, quality: 'ultra' },
    ]) {
      it(`${v.name}: at most three large rises in any second, no full-screen white`, async () => {
        const s = await open(`/?t=28&paused=1&quality=${v.quality}`, { viewport: { width: v.width, height: v.height } });
        await ready(s.page);
        const frames = await s.page.evaluate(({ from, to, fps }) => {
          const source = document.querySelector('canvas')!;
          const small = document.createElement('canvas');
          small.width = source.width >= source.height ? 96 : 54;
          small.height = source.width >= source.height ? 54 : 96;
          const ctx = small.getContext('2d', { willReadFrequently: true })!;
          ctx.imageSmoothingQuality = 'high';
          const lin = new Float64Array(256).map((_, i) => {
            const c = i / 255;
            return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
          });
          const out: number[][] = [];
          for (let i = 0; i <= (to - from) * fps; i++) {
            window.__renderFrame!(from + i / fps);
            ctx.drawImage(source, 0, 0, small.width, small.height);
            const d = ctx.getImageData(0, 0, small.width, small.height).data;
            // [whole frame, then a 4 x 3 grid], mean relative luminance
            const sum = new Array<number>(13).fill(0);
            const count = new Array<number>(13).fill(0);
            for (let y = 0; y < small.height; y++) {
              for (let x = 0; x < small.width; x++) {
                const p = (y * small.width + x) * 4;
                const l = 0.2126 * lin[d[p]] + 0.7152 * lin[d[p + 1]] + 0.0722 * lin[d[p + 2]];
                const cell = 1 + Math.floor((x * 4) / small.width) + 4 * Math.floor((y * 3) / small.height);
                sum[0] += l; count[0]++; sum[cell] += l; count[cell]++;
              }
            }
            out.push(sum.map((n, k) => n / count[k]));
          }
          return out;
        }, { from: FROM, to: TO, fps: FPS });
        await s.close();
        const whole = frames.map((f) => f[0]);
        const jump = Math.max(...whole.map((x, i) => (i ? x - whole[i - 1] : 0)));
        const strict = worstSecond(rises(whole, WHOLE));
        const wcag = worstSecond(rises(whole, WCAG));
        const cells = Array.from({ length: 12 }, (_, c) => worstSecond(rises(frames.map((f) => f[c + 1]), WCAG)))
          .reduce((a, b) => (b.n > a.n ? b : a));
        const peakCell = Math.max(...frames.flatMap((f) => f.slice(1)));
        console.log(
          `flash ${v.name}: peak mean ${Math.max(...whole).toFixed(3)}, peak cell ${peakCell.toFixed(3)}, ` +
          `largest one-frame rise ${jump.toFixed(4)}; worst second: whole>=${WHOLE} ${strict.n} (t=${strict.at}), ` +
          `whole>=${WCAG} ${wcag.n}, cell>=${WCAG} ${cells.n} (t=${cells.at})`,
        );
        expect(strict.n).toBeLessThanOrEqual(3);
        expect(wcag.n).toBeLessThanOrEqual(3);
        expect(cells.n).toBeLessThanOrEqual(3);
        expect(Math.max(...whole)).toBeLessThan(0.8); // never a white screen
      });
    }
  });

  describe('reduced motion', () => {
    /** records what the film asks of WebGL */
    const spy = (): void => {
      const log = { cameras: new Set<string>(), stars: 0, flashes: 0, twinkle: 0 };
      (window as unknown as { __log: typeof log }).__log = log;
      const names = new WeakMap<WebGLUniformLocation, string>();
      const gl = WebGL2RenderingContext.prototype;
      const { getUniformLocation, uniformMatrix4fv, uniform1f, drawArraysInstanced } = gl;
      gl.getUniformLocation = function (p, name) {
        const loc = getUniformLocation.call(this, p, name);
        if (loc) names.set(loc, name);
        return loc;
      };
      gl.uniformMatrix4fv = function (loc: WebGLUniformLocation | null, transpose: boolean, data: Float32List) {
        if (loc && names.get(loc) === 'uViewProj') log.cameras.add(Array.from(data as Float32Array, (n) => n.toFixed(4)).join());
        uniformMatrix4fv.call(this, loc, transpose, data);
      };
      gl.uniform1f = function (loc, x) {
        const name = loc ? names.get(loc) : '';
        // the steady glow on the falling ember (1.8% of the height) is not a break flash
        if (name === 'uRadiusPx' && Math.abs(x / this.drawingBufferHeight - 0.018) > 1e-4) log.flashes++;
        if (name === 'uTwinkle' && x !== 0) log.twinkle++;
        uniform1f.call(this, loc, x);
      };
      gl.drawArraysInstanced = function (mode, first, count, instances) {
        if (count === 58) log.stars += instances; // (28 segments + 1) * 2: a star ribbon
        drawArraysInstanced.call(this, mode, first, count, instances);
      };
    };
    const run = async (reducedMotion: 'reduce' | 'no-preference') => {
      const s = await open('/?t=1&paused=1&quality=high', { reducedMotion }, { script: spy });
      await ready(s.page);
      const result = await s.page.evaluate(() => {
        const log = (window as unknown as { __log: { cameras: Set<string>; stars: number; flashes: number; twinkle: number } }).__log;
        log.cameras.clear();
        log.stars = log.flashes = log.twinkle = 0;
        for (let t = 0; t <= 52; t += 0.1) window.__renderFrame!(t);
        return { cameras: log.cameras.size, stars: log.stars, flashes: log.flashes, twinkle: log.twinkle };
      });
      expect(s.errors).toEqual([]);
      await s.close();
      return result;
    };
    it('no camera movement, about 40% of the shells, no strobes, no break flashes', async () => {
      const full = await run('no-preference');
      const calm = await run('reduce');
      console.log('reduced motion', { full, calm, starShare: (calm.stars / full.stars).toFixed(2) });
      expect(full.cameras).toBeGreaterThan(100);
      expect(full.flashes).toBeGreaterThan(0);
      expect(full.twinkle).toBeGreaterThan(0);
      expect(calm.cameras).toBeLessThanOrEqual(2); // main pass and its mirror
      expect(calm.flashes).toBe(0);
      expect(calm.twinkle).toBe(0);
      expect(calm.stars / full.stars).toBeGreaterThan(0.28);
      expect(calm.stars / full.stars).toBeLessThan(0.52);
    });
  });
}
