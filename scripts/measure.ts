// Frame cost at the heaviest moment, per quality tier and orientation. Needs a build in dist/.
//   node scripts/measure.ts [--t=48.5] [--frames=90]
// Each frame is forced to finish on the GPU with a 1x1 readPixels. This is headless: no compositor,
// no display sync and no thermal soak, so it is not the frame rate a viewer sees.
import { chromium } from 'playwright';
import { preview } from 'vite';

const args = new Map(process.argv.slice(2).map((a) => {
  const [k, ...v] = a.replace(/^--/, '').split('=');
  return [k, v.join('=')];
}));
const t = Number(args.get('t') ?? 48.5);
const frames = Number(args.get('frames') ?? 90);

const server = await preview({ preview: { port: 4189, strictPort: false, host: '127.0.0.1' }, logLevel: 'error' });
const url = server.resolvedUrls!.local[0];
const browser = await chromium.launch({
  channel: 'chromium',
  args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu', '--force_high_performance_gpu'],
});

let printedGpu = false;
for (const [width, height] of [[3840, 2160], [2160, 3840]]) {
  for (const tier of ['ultra', 'high', 'medium', 'low']) {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
    await page.goto(`${url}?t=${t}&paused=1&quality=${tier}`);
    await page.waitForFunction(() => window.__ready === true, undefined, { timeout: 180_000 });
    const r = await page.evaluate(({ t, frames }) => {
      const canvas = document.querySelector<HTMLCanvasElement>('#film')!;
      const gl = canvas.getContext('webgl2')!;
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const pixel = new Uint8Array(4);
      const finish = (): void => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
      const draw = (i: number): void => window.__renderFrame!(t + (i % 60) / 60);
      for (let i = 0; i < 60; i++) draw(i); // let the GPU clocks come up
      finish();
      const times: number[] = [];
      const cpu: number[] = [];
      for (let i = 0; i < frames; i++) {
        const t0 = performance.now();
        draw(i);
        const t1 = performance.now();
        finish();
        times.push(performance.now() - t0);
        cpu.push(t1 - t0);
      }
      const start = performance.now();
      for (let i = 0; i < frames; i++) draw(i);
      finish();
      const batch = (performance.now() - start) / frames;
      times.sort((a, b) => a - b);
      cpu.sort((a, b) => a - b);
      return {
        gpu: ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : 'unknown',
        size: `${gl.drawingBufferWidth}x${gl.drawingBufferHeight}`,
        median: times[Math.floor(frames * 0.5)],
        p95: times[Math.floor(frames * 0.95)],
        cpu: cpu[Math.floor(frames * 0.5)],
        batch,
      };
    }, { t, frames });
    if (!printedGpu) console.log(`GPU: ${r.gpu}`);
    printedGpu = true;
    console.log(`${width > height ? 'landscape' : 'portrait '} ${tier.padEnd(6)} ${r.size.padEnd(9)} synced median ${r.median.toFixed(1)} ms, p95 ${r.p95.toFixed(1)} ms, batch ${r.batch.toFixed(1)} ms/frame, CPU submit ${r.cpu.toFixed(1)} ms`);
    await page.close();
  }
}
await browser.close();
await server.close();
