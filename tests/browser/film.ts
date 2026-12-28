// Star motion on the GPU, determinism, black squares, context loss, build size.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { PRESETS } from '../../src/fireworks/presets';
import { STAR_VERT } from '../../src/fireworks/shaders/star';
import { chromium } from 'playwright';
import { difference, frameAt, gpuDifference, open, ready, state, uiState } from './harness';

export function filmTests(): void {
  describe('star motion (the shader code itself, read back from the GPU)', () => {
    it('starPos matches small-step numerical integration within 0.1 units, for every preset', async () => {
      const flight = /vec3 flight\(vec3 from, vec3 v0, float t\)\{[\s\S]*?\n\}/.exec(STAR_VERT)?.[0];
      const starPos = /vec3 starPos\(float t\)\{[\s\S]*?\n\}/.exec(STAR_VERT)?.[0];
      expect(flight).toBeTruthy();
      expect(starPos).toBeTruthy();
      const vert = `#version 300 es
precision highp float;
uniform float uDrag, uGravity, uStep;
uniform vec3 uCenter, uV0;
uniform float uEmberAt, uCurl;
const vec4 aSeed = vec4(0.0);
vec3 v0, splitPos, childVel; float splitT;
${flight}
${starPos}
out vec3 oPos;
void main(){ v0 = uV0; splitT = 1e6; oPos = starPos(float(gl_VertexID) * uStep); }`;
      const cases = Object.entries(PRESETS).map(([name, p]) => ({
        name, k: p.k, g: p.g, life: p.life * 1.15, v: p.parts[0].v,
      }));
      const s = await open('/?t=1&paused=1');
      const worst = await s.page.evaluate(({ vert, cases }) => {
        const gl = document.createElement('canvas').getContext('webgl2')!;
        const compile = (type: number, src: string): WebGLShader => {
          const sh = gl.createShader(type)!;
          gl.shaderSource(sh, src);
          gl.compileShader(sh);
          if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh)!);
          return sh;
        };
        const prog = gl.createProgram()!;
        gl.attachShader(prog, compile(gl.VERTEX_SHADER, vert));
        gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, '#version 300 es\nvoid main(){}'));
        gl.transformFeedbackVaryings(prog, ['oPos'], gl.INTERLEAVED_ATTRIBS);
        gl.linkProgram(prog);
        gl.useProgram(prog);
        const N = 120;
        const buf = gl.createBuffer();
        gl.bindBuffer(gl.TRANSFORM_FEEDBACK_BUFFER, buf);
        gl.bufferData(gl.TRANSFORM_FEEDBACK_BUFFER, N * 12, gl.STATIC_READ);
        gl.enable(gl.RASTERIZER_DISCARD);
        return cases.map((c) => {
          const u = (n: string) => gl.getUniformLocation(prog, n);
          const v0 = [c.v * 0.6, c.v * 0.7, -c.v * 0.39];
          const center = [3, 11, -2];
          const step = c.life / (N - 1);
          gl.uniform1f(u('uDrag'), c.k);
          gl.uniform1f(u('uGravity'), c.g);
          gl.uniform1f(u('uStep'), step);
          gl.uniform1f(u('uEmberAt'), 1e6);
          gl.uniform3fv(u('uCenter'), center);
          gl.uniform3fv(u('uV0'), v0);
          gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, buf);
          gl.beginTransformFeedback(gl.POINTS);
          gl.drawArrays(gl.POINTS, 0, N);
          gl.endTransformFeedback();
          gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, null);
          const out = new Float32Array(N * 3);
          gl.bindBuffer(gl.TRANSFORM_FEEDBACK_BUFFER, buf);
          gl.getBufferSubData(gl.TRANSFORM_FEEDBACK_BUFFER, 0, out);
          // midpoint integration of v' = -k v - g with 0.1 ms steps
          const p = [...center], v = [...v0];
          const dt = 1e-4;
          let time = 0, error = 0;
          for (let i = 0; i < N; i++) {
            while (time < i * step - 1e-9) {
              const h = Math.min(dt, i * step - time);
              for (let a = 0; a < 3; a++) {
                const g = a === 1 ? c.g : 0;
                const mid = v[a] + (-c.k * v[a] - g) * h / 2;
                p[a] += mid * h;
                v[a] += (-c.k * mid - g) * h;
              }
              time += h;
            }
            error = Math.max(error, Math.hypot(out[i * 3] - p[0], out[i * 3 + 1] - p[1], out[i * 3 + 2] - p[2]));
          }
          return { name: c.name, error };
        });
      }, { vert, cases });
      await s.close();
      for (const w of worst) expect(w.error, w.name).toBeLessThan(0.1);
    });
  });

  describe('determinism', () => {
    for (const size of [{ width: 960, height: 540 }, { width: 390, height: 844 }]) {
      it(`renderFrame gives the same pixels jumped to and played up to (${size.width}x${size.height})`, async () => {
        const results: string[] = [];
        for (const target of [24.3, 31.5, 42.8, 54.5, 57]) {
          const jumped = await open('/?t=0&paused=1', { viewport: size });
          await ready(jumped.page);
          const first = await frameAt(jumped.page, target);
          await jumped.page.evaluate((t) => {
            for (let i = 0; i / 60 < t; i++) window.__renderFrame!(i / 60);
          }, target);
          const played = await frameAt(jumped.page, target);
          await frameAt(jumped.page, 59.9); // and after jumping back
          const back = await frameAt(jumped.page, target);
          await jumped.close();
          const fresh = await open(`/?t=${target}&paused=1`, { viewport: size });
          await ready(fresh.page);
          const other = await frameAt(fresh.page, target);
          await fresh.close();
          expect(first.some((x) => x > 40)).toBe(true);
          for (const [how, frame] of [['played up to', played], ['jumped back to', back], ['fresh page at', other]] as const) {
            const d = gpuDifference(first, frame);
            if (d !== 'same') results.push(`${how} ${target}: ${d}`);
          }
          expect(jumped.errors).toEqual([]);
        }
        expect(results).toEqual([]);
      });
    }
  });

  describe('determinism of the code, without GPU rounding (software renderer)', () => {
    it('renderFrame(t) is exactly the same whatever was drawn before', async () => {
      const software = await chromium.launch({
        channel: 'chromium', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
      });
      try {
        const s = await open('/?t=0&paused=1', { viewport: { width: 480, height: 270 } }, { browser: software });
        await ready(s.page);
        const results: string[] = [];
        for (const target of [3, 24.3, 31.5, 42.8, 54.5, 57]) {
          const first = await frameAt(s.page, target);
          for (const before of [17, 38, 49, 59.9]) {
            await frameAt(s.page, before);
            const d = difference(first, await frameAt(s.page, target));
            if (d !== 'identical') results.push(`${target} after ${before}: ${d}`);
          }
          // played up to: the two seconds before, frame by frame
          await s.page.evaluate((t) => {
            for (let i = 120; i > 0; i--) window.__renderFrame!(Math.max(0, t - i / 60));
          }, target);
          const d = difference(first, await frameAt(s.page, target));
          if (d !== 'identical') results.push(`${target} played up to: ${d}`);
        }
        expect(results).toEqual([]);
        expect(s.errors).toEqual([]);
        await s.close();
      } finally {
        await software.close();
      }
    }, 400_000);
  });

  describe('image faults', () => {
    for (const size of [{ width: 960, height: 540 }, { width: 540, height: 960 }]) {
      it(`no black squares from NaN, every 0.25 s of the film (${size.width}x${size.height})`, async () => {
        const s = await open('/?t=0&paused=1&quality=high', { viewport: size });
        await ready(s.page);
        const bad = await s.page.evaluate(() => {
          const canvas = document.querySelector('canvas')!;
          const gl = canvas.getContext('webgl2')!;
          const px = new Uint8Array(canvas.width * canvas.height * 4);
          const out: string[] = [];
          for (let i = 0; i <= 240; i++) {
            window.__renderFrame!(i / 4);
            gl.readPixels(0, 0, canvas.width, canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, px);
            // the night is never pure black (#04050F); count pixels that are
            let black = 0;
            for (let p = 0; p < px.length; p += 4) if (px[p] + px[p + 1] + px[p + 2] === 0) black++;
            if (black > 64) out.push(`t=${i / 4}: ${black} black pixels`);
          }
          return out;
        });
        expect(bad).toEqual([]);
        expect(s.errors).toEqual([]);
        await s.close();
      });
    }
  });

  describe('WebGL context loss', () => {
    const cycle = async (): Promise<void> => {
      const canvas = document.querySelector('canvas')!;
      const ext = canvas.getContext('webgl2')!.getExtension('WEBGL_lose_context')!;
      const wait = (name: string) => new Promise((r) => canvas.addEventListener(name, r, { once: true }));
      const lost = wait('webglcontextlost');
      ext.loseContext();
      await lost;
      await new Promise((r) => setTimeout(r, 200));
      const restored = wait('webglcontextrestored');
      ext.restoreContext();
      await restored;
    };
    it('after restore every scene renders the same pixels as before', async () => {
      const s = await open('/?t=31.5&paused=1&quality=high');
      await ready(s.page);
      const times = [3, 17, 24.3, 31.5, 42.8, 54.5, 57.5];
      const before: Buffer[] = [];
      for (const t of times) before.push(await frameAt(s.page, t));
      await s.page.evaluate(cycle);
      const results: string[] = [];
      for (const [i, t] of times.entries()) {
        const d = gpuDifference(before[i], await frameAt(s.page, t));
        if (d !== 'same') results.push(`t=${t}: ${d}`);
      }
      expect(results).toEqual([]);
      expect(s.errors).toEqual([]);
      await s.close();
    });
    it('during playback the film carries on from the current time', async () => {
      const s = await open('/?debug=1');
      await ready(s.page);
      await s.page.click('.intro-button');
      await s.page.waitForTimeout(1500);
      await s.page.evaluate(cycle);
      const read = () => s.page.locator('.debug').textContent().then((x) => Number(/^t ([\d.]+)/.exec(x!)![1]));
      const a = await read();
      await s.page.waitForTimeout(1500);
      expect(await read()).toBeGreaterThan(a + 1);
      expect(await uiState(s.page)).toBe('playing');
      expect(s.errors).toEqual([]);
      await s.close();
    });
  });

  describe('build output', () => {
    it('initial JavaScript is under 150 KB gzipped', () => {
      const html = readFileSync(join(state.outDir, 'index.html'), 'utf8');
      const initial = [...html.matchAll(/(?:src|href)="\/(assets\/[^"]+\.js)"/g)].map((m) => m[1]);
      expect(initial.length).toBeGreaterThan(0);
      const bytes = initial.reduce((n, f) => n + gzipSync(readFileSync(join(state.outDir, f))).length, 0);
      console.log(`initial JS: ${(bytes / 1024).toFixed(1)} KB gzipped`);
      expect(bytes).toBeLessThan(150 * 1024);
      expect(readdirSync(join(state.outDir, 'assets')).length).toBeGreaterThan(0);
    });
  });
}
