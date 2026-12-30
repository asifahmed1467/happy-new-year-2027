// Checks the public site in a clean browser: node scripts/check-live.ts <url>
import { chromium } from 'playwright';

const url = (process.argv[2] ?? '').replace(/\/$/, '');
const browser = await chromium.launch({ channel: 'chromium', args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu'] });
const errors: string[] = [];
async function open(path: string, width = 1280, height = 720) {
  const page = await browser.newPage({ viewport: { width, height } });
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`${path}: ${m.text()}`); });
  page.on('pageerror', (e) => errors.push(`${path}: ${e.message}`));
  const res = await page.goto(url + path);
  console.log(path, width, height, 'HTTP', res?.status(), res?.url(), (await page.title()));
  await page.waitForFunction(() => window.__ready === true, undefined, { timeout: 60_000 });
  return page;
}
const shot = (name: string) => `stills/live/${name}.png`;

let page = await open('/?button');
await page.screenshot({ path: shot('start') });
await page.click('.intro-button');
await page.waitForTimeout(3000);
console.log('state after tap', await page.evaluate(() => document.querySelector<HTMLElement>('.ui')!.dataset.state));
await page.close();

for (const [t, w, h] of [[30.1, 1280, 720], [31.5, 390, 844], [59.8, 1280, 720], [59.8, 390, 844]] as const) {
  page = await open(`/?t=${t}&paused=1`, w, h);
  await page.screenshot({ path: shot(`t${t}-${w}`) });
  await page.close();
}
page = await open('/#to=Rafi&from=Asha', 390, 844);
console.log('names', await page.evaluate(() => document.querySelector('.wish-names')!.textContent));
await page.close();
page = await open('/?live=1');
console.log('live intro', await page.locator('.intro-main').textContent());
await page.screenshot({ path: shot('live') });
await page.close();
for (const asset of ['/og.jpg', '/favicon.svg']) {
  const res = await fetch(url + asset);
  console.log(asset, res.status, res.headers.get('x-content-type-options'));
}
console.log('errors', errors);
await browser.close();
