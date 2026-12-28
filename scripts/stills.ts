// Screenshots at fixed times.
//   npm run stills -- [--url=http://localhost:5181] [--times=4,30.1] [--out=stills/dir] [--orient=both|landscape|portrait] [--query=quality=ultra]
// Without --url it starts its own dev server.
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { createServer, type ViteDevServer } from 'vite';

const args = new Map(process.argv.slice(2).map((a) => {
  const [k, ...v] = a.replace(/^--/, '').split('=');
  return [k, v.join('=')];
}));
const times = (args.get('times') ?? '4,11,17,25,30.1,31.5,34,37,40.5,42.8,44.8,49,51.8,54.5,57,59.8').split(',').map(Number);
const out = args.get('out') ?? 'stills';
const orient = args.get('orient') ?? 'both';
const extra = args.get('query') ? `&${args.get('query')}` : '';

let server: ViteDevServer | null = null;
let url = args.get('url');
if (!url) {
  server = await createServer({ server: { port: 5175, strictPort: false }, logLevel: 'error' });
  await server.listen();
  url = server.resolvedUrls!.local[0];
}
url = url.replace(/\/$/, '');

export const GPU_ARGS = ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu', '--force_high_performance_gpu'];
const browser = await chromium.launch({ channel: 'chromium', args: GPU_ARGS });
mkdirSync(out, { recursive: true });
const sizes = { landscape: [1920, 1080], portrait: [1080, 1920] } as const;
let failed = false;

for (const name of ['landscape', 'portrait'] as const) {
  if (orient !== 'both' && orient !== name) continue;
  const [width, height] = sizes[name];
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.log(`[${m.type()}] ${m.text()}`); });
  page.on('pageerror', (e) => { failed = true; console.log(`[pageerror] ${e.message}`); });
  await page.goto(`${url}/?t=${times[0]}&paused=1&quality=ultra${extra}`);
  await page.waitForFunction(() => window.__ready === true, undefined, { timeout: 60_000 });
  for (const t of times) {
    const data = await page.evaluate((time) => {
      window.__renderFrame!(time);
      return document.querySelector('canvas')!.toDataURL('image/png');
    }, t);
    const file = `${out}/${name}-${t.toFixed(1).padStart(4, '0')}.png`;
    writeFileSync(file, Buffer.from(data.slice(data.indexOf(',') + 1), 'base64'));
    console.log(file);
  }
  const renderer = await page.evaluate(() => {
    const gl = document.createElement('canvas').getContext('webgl2')!;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    return ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : 'unknown';
  });
  console.log(`GPU: ${renderer}`);
  await page.close();
}
await browser.close();
await server?.close();
process.exit(failed ? 1 : 0);
