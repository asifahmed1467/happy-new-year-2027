// One production build (in a temporary folder, so dist/ is not touched), served on port 5186.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, preview, type PreviewServer } from 'vite';
import { chromium, type Browser, type BrowserContextOptions, type Page } from 'playwright';
import { CONFIG } from '../../src/config';

export const PORT = 5186;
export const BASE = `http://localhost:${PORT}`;
export const GPU_ARGS = ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu'];
export const MIDNIGHT_MS = Date.parse(CONFIG.midnight);
const ROOT = fileURLToPath(new URL('../..', import.meta.url));

export const state: { browser: Browser; outDir: string; server: PreviewServer | null } = {
  browser: null as unknown as Browser,
  outDir: '',
  server: null,
};

export const launchChromium = (): Promise<Browser> => chromium.launch({ channel: 'chromium', args: GPU_ARGS });

export async function setup(): Promise<void> {
  state.outDir = mkdtempSync(join(tmpdir(), 'hny-qa-'));
  // vitest sets NODE_ENV=test; build exactly what `npm run build` builds
  const env = process.env.NODE_ENV;
  process.env.NODE_ENV = 'production';
  await build({ root: ROOT, mode: 'production', logLevel: 'error', build: { outDir: state.outDir, emptyOutDir: true } });
  state.server = await preview({
    root: ROOT, logLevel: 'error', build: { outDir: state.outDir }, preview: { port: PORT, strictPort: true },
  });
  process.env.NODE_ENV = env;
  state.browser = await launchChromium();
}

export async function teardown(): Promise<void> {
  await state.browser?.close();
  await state.server?.close();
  if (state.outDir) rmSync(state.outDir, { recursive: true, force: true });
}

export interface Session {
  page: Page;
  errors: string[];
  close(): Promise<void>;
}

export async function open(
  path: string,
  options: BrowserContextOptions = {},
  init?: { fakeNow?: number; script?: () => void; browser?: Browser },
): Promise<Session> {
  const context = await (init?.browser ?? state.browser).newContext({
    viewport: { width: 640, height: 360 }, deviceScaleFactor: 1, ...options,
  });
  if (init?.fakeNow !== undefined) {
    // a mocked wall clock: Date.now runs from `fakeNow`; frames and audio stay real
    await context.addInitScript((fake) => {
      const real = Date.now.bind(Date);
      const offset = fake - real();
      Date.now = () => real() + offset;
    }, init.fakeNow);
  }
  if (init?.script) await context.addInitScript(init.script);
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  // the film starts by itself for visitors; tests use the start screen unless they ask for ?auto
  const url = new URL(path, BASE);
  if (!url.searchParams.has('auto')) url.searchParams.set('button', '1');
  await page.goto(url.href);
  return { page, errors, close: () => context.close() };
}

export const ready = (page: Page): Promise<unknown> =>
  page.waitForFunction(() => window.__ready === true, undefined, { timeout: 60_000 });

/** film time from the ?debug=1 panel, with the wall clock read in the same task */
export const filmTime = (page: Page): Promise<{ t: number; now: number }> =>
  page.evaluate(() => ({
    t: Number(/^t (-?[\d.]+)/.exec(document.querySelector('.debug')?.textContent ?? '')?.[1] ?? NaN),
    now: Date.now(),
  }));

export const uiState = (page: Page): Promise<string | undefined> =>
  page.evaluate(() => document.querySelector<HTMLElement>('.ui')?.dataset.state);

/** the raw pixels of the frame at time t (page must be ?paused=1) */
export const frameAt = async (page: Page, t: number): Promise<Buffer> =>
  Buffer.from(await page.evaluate((time) => {
    window.__renderFrame!(time);
    const canvas = document.querySelector('canvas')!;
    const px = new Uint8Array(canvas.width * canvas.height * 4);
    const gl = canvas.getContext('webgl2')!;
    gl.readPixels(0, 0, canvas.width, canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, px);
    let binary = '';
    for (let i = 0; i < px.length; i += 0x8000) binary += String.fromCharCode(...px.subarray(i, i + 0x8000));
    return btoa(binary);
  }, t), 'base64');

/** "identical", or how many colour values differ and by how much */
export function difference(a: Buffer, b: Buffer): string {
  if (a.equals(b)) return 'identical';
  let n = 0, max = 0;
  for (let i = 0; i < a.length; i++) {
    const d = Math.abs(a[i] - b[i]);
    if (d) n++;
    if (d > max) max = d;
  }
  return `${n} of ${a.length} values differ, by up to ${max}/255`;
}

/**
 * The same comparison, allowing what a real GPU does on its own: a handful of values off by one step
 * (measured: at most 6 of ~2 million on Intel UHD / D3D11, none on the software renderer, where the
 * tests demand exact equality).
 */
export function gpuDifference(a: Buffer, b: Buffer): string {
  let n = 0, max = 0;
  for (let i = 0; i < a.length; i++) {
    const d = Math.abs(a[i] - b[i]);
    if (d) n++;
    if (d > max) max = d;
  }
  return a.length === b.length && max <= 1 && n <= 20 ? 'same' : difference(a, b);
}

/** replace the wall clock of an already loaded page, so that loading time does not count */
export const setWallClock = (page: Page, fakeNow: number): Promise<void> =>
  page.evaluate((fake) => {
    const real = Date.now.bind(Date);
    const offset = fake - real();
    Date.now = () => real() + offset;
  }, fakeNow);
