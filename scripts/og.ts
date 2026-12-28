// The 1200x630 Open Graph image, taken from t = 57.5.
import { writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
import { createServer } from 'vite';

const server = await createServer({ server: { port: 5178 }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch({ channel: 'chromium', args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu'] });
const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
await page.goto(`${server.resolvedUrls!.local[0]}?t=57.5&paused=1&quality=ultra`);
await page.waitForFunction(() => window.__ready === true, undefined, { timeout: 60_000 });
const data = await page.evaluate(() => {
  window.__renderFrame!(57.5);
  return document.querySelector('canvas')!.toDataURL('image/jpeg', 0.9);
});
writeFileSync('public/og.jpg', Buffer.from(data.slice(data.indexOf(',') + 1), 'base64'));
await browser.close();
await server.close();
