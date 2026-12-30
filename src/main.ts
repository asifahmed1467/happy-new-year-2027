// Boot, mode selection, the frame loop.
import './style.css';
import { CONFIG } from './config';
import type { AppApi, FilmState, ShellCue } from './core/contracts';
import { DURATION } from './core/contracts';
import { createClock, perfNow, wallNow } from './core/clock';
import { mulberry32 } from './core/rng';
import { TIERS } from './core/quality';
import { createContext } from './gl/context';
import { createRenderer, type Renderer } from './film/renderFrame';
import { loadBackdrop } from './scenery/backdrop';
import { SCENES } from './film/timeline';
import { COMETS, SHELLS } from './film/cues';
import { FOV } from './film/layout';
import { createFireworks } from './fireworks';
import { createScenery } from './scenery';
import { createLettering } from './lettering';
import { createQuilt } from './post/quilt';
import { createScore } from './audio/score';
import { createSong, type Song } from './ui/song';
import { createUI } from './ui';
import { drawCaption, loadCaptionFonts } from './post/caption';

declare global {
  interface Window {
    __ready?: boolean;
    __renderFrame?: (t: number) => void;
    /** average `samples` sub-frames of a 180 degree shutter, add the wish, return a JPEG */
    __exportFrame?: (frame: number, fps: number, samples: number) => Promise<Blob>;
    __renderScore?: (sampleRate: number) => Promise<string>;
  }
}

const query = new URLSearchParams(location.search);
const canvas = document.querySelector<HTMLCanvasElement>('#film')!;
const exporting = query.has('export');
const debug = query.has('debug');
const reducedMotion = !exporting && matchMedia('(prefers-reduced-motion: reduce)').matches;

async function boot(): Promise<void> {
  const gallery = import.meta.glob<{ runGallery(c: HTMLCanvasElement): void }>('./fireworks/gallery.ts');
  const loadGallery = gallery['./fireworks/gallery.ts'];
  if (query.has('gallery') && loadGallery) {
    (await loadGallery()).runGallery(canvas);
    return;
  }

  const info = createContext(canvas, exporting);
  if (!info) {
    showPoster();
    return;
  }
  const { gl, hdr } = info;

  let tier = Math.max(0, TIERS.findIndex((q) => q.name === query.get('quality')));
  if (!query.has('quality')) tier = 0; // chooseTier() steps down from here
  if (exporting) tier = 0;

  const shells: readonly ShellCue[] = reducedMotion
    ? SHELLS.filter((s, i) => s.preset !== 'jonaki' && (s.preset === 'willowHero' || (i + 1) % 5 < 2))
    : SHELLS;
  const fireworks = createFireworks(shells, COMETS);
  const scenery = createScenery();
  const renderer: Renderer = createRenderer({
    gl,
    hdr,
    layers: { ...scenery, smoke: fireworks.smoke, fireworks: fireworks.fireworks, lettering: createLettering() },
    quilt: createQuilt(),
    shells,
    taps: fireworks.tapShells,
    quality: TIERS[tier],
    reducedMotion,
  });
  await loadBackdrop();
  renderer.init();

  // under `npm run dev` the local file plays instead; the export keeps the built-in music
  const withSong = !!CONFIG.spotifyTrack && !import.meta.env.DEV && !exporting && !query.has('t');
  let song: Song | null = null;
  const score = createScore(shells, COMETS, withSong);
  const clock = createClock();
  let state: FilmState = 'waiting';
  let muted = false;
  let armed = false;
  let lost = false;
  let tapCount = 0;
  const tapRandom = mulberry32(31);

  function resize(): void {
    const dpr = exporting ? 1 : window.devicePixelRatio || 1;
    let w = canvas.clientWidth * dpr;
    let h = canvas.clientHeight * dpr;
    const limit = TIERS[tier].longestSide / Math.max(w, h);
    if (limit < 1) { w *= limit; h *= limit; }
    w = Math.max(2, Math.round(w));
    h = Math.max(2, Math.round(h));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  }

  /** every shader is compiled; also draw one frame of every kind of moment so nothing stutters later */
  function warmUp(): void {
    for (const t of [3, 17, 24.3, 30.05, 36.5, 42.8, 45.9, 48.5, 54, 57.5]) renderer.renderFrame(t);
  }

  function chooseTier(): void {
    for (; tier < TIERS.length - 1; tier++) {
      renderer.setQuality(TIERS[tier]);
      resize();
      const pixel = new Uint8Array(4);
      const start = perfNow();
      for (let i = 0; i < 40; i++) renderer.renderFrame(48.5 + i / 60);
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel); // wait for the GPU
      if ((perfNow() - start) / 40 <= 17) break;
    }
    renderer.setQuality(TIERS[tier]);
  }

  const midnightStart = (): number => Date.parse(CONFIG.midnight) - 30_000; // film t = 0, in wall-clock ms

  const app: AppApi = {
    canvas,
    reducedMotion,
    state: () => state,
    now: () => clock.time(),
    start(fromT) {
      armed = false;
      // (Midnight mode may start without a gesture; unlock() then has no effect until the first tap)
      void score.unlock().then(() => { if (state === 'playing') score.play(clock.time()); });
      clock.seek(fromT);
      clock.play();
      state = 'playing';
      score.play(fromT);
      song?.play(fromT);
    },
    arm() {
      armed = true;
      void score.unlock();
      void navigator.wakeLock?.request('screen').catch(() => {});
    },
    play() {
      if (state !== 'paused') return;
      clock.play();
      state = 'playing';
      score.play(clock.time());
      song?.play(clock.time());
    },
    pause() {
      if (state !== 'playing' && state !== 'ended') return;
      clock.pause();
      score.pause();
      song?.pause();
      state = 'paused';
    },
    replay() {
      for (const s of fireworks.tapShells) s.t = -1;
      app.start(0);
    },
    setMuted(m) {
      muted = m;
      score.setMuted(m);
      song?.setMuted(m);
    },
    isMuted: () => muted,
    tap(cssX, cssY) {
      if (state !== 'ended') return;
      const frame = renderer.frame;
      const rect = canvas.getBoundingClientRect();
      const halfH = Math.tan(FOV / 2) * frame.camera.distance;
      const x = ((cssX - rect.left) / rect.width - 0.5) * 2 * halfH * (rect.width / rect.height);
      const y = frame.camera.target[1] + (0.5 - (cssY - rect.top) / rect.height) * 2 * halfH;
      const now = clock.time();
      // the free or oldest of the six slots
      let slot = fireworks.tapShells[0];
      for (const s of fireworks.tapShells) if (s.t < slot.t) slot = s;
      if (slot.t >= 0 && now - slot.t < 2) return;
      const presets = ['peony', 'palm', 'alponaSmall', 'ringed', 'willowSide', 'crossette'] as const;
      const threads = ['marigold', 'pink', 'green', 'teal', 'vermilion', 'silver'] as const;
      slot.t = now;
      slot.x = x;
      slot.y = y;
      slot.preset = presets[tapCount % presets.length];
      slot.thread = threads[Math.floor(tapRandom() * threads.length)];
      tapCount++;
      score.tap(x);
    },
  };

  resize();
  addEventListener('resize', () => {
    resize();
    if (state !== 'playing') renderer.renderFrame(stillTime());
  });
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); lost = true; });
  canvas.addEventListener('webglcontextrestored', () => {
    createContext(canvas, exporting); // re-enable extensions
    renderer.init();
    lost = false;
    renderer.renderFrame(stillTime());
  });

  const frozen = query.has('t') ? Number(query.get('t')) : null;
  const stillTime = (): number => (frozen !== null && state === 'waiting' ? frozen : state === 'waiting' ? 4 : clock.time());

  warmUp();

  if (exporting) {
    await loadCaptionFonts();
    installExport(renderer, score);
    window.__ready = true;
    return;
  }

  const panel = debug ? createDebugPanel(gl) : null;

  if (frozen !== null) {
    clock.seek(frozen);
    if (query.has('paused')) {
      renderer.renderFrame(frozen);
      panel?.(frozen, renderer);
      window.__renderFrame = (t) => renderer.renderFrame(t);
      window.__ready = true;
      return;
    }
    clock.play();
    state = 'playing';
  } else {
    if (!query.has('quality')) chooseTier();
    resize();
  }

  const ui = frozen === null ? createUI(app) : null;
  // after the interface, so that the film's own buttons come first for the keyboard
  if (withSong) song = createSong(CONFIG.spotifyTrack);

  // Midnight mode: a page opened before the film window starts by itself, tapped or not
  const live = query.get('live') === '1' && frozen === null;
  let waitingForMidnight = live && wallNow() < midnightStart();
  // sound needs a gesture: if the film is already running silently, the first one brings it in
  addEventListener('pointerdown', () => {
    if (state === 'playing' && score.filmTime() === null) {
      void score.unlock().then(() => { if (state === 'playing') score.play(clock.time()); });
    }
  });
  let resync = 0;

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      if (state === 'playing') { app.pause(); hiddenPause = true; }
    } else if (hiddenPause) {
      hiddenPause = false;
      app.play();
    }
  });
  let hiddenPause = false;

  let last = perfNow();
  let slow = 0;
  let count = 0;
  let scene = 0;

  function loop(): void {
    requestAnimationFrame(loop);
    const now = perfNow();
    const dt = now - last;
    last = now;
    if (lost) return;
    if (waitingForMidnight && state !== 'waiting') waitingForMidnight = false; // already started by a tap
    if (armed || waitingForMidnight) {
      const t = (wallNow() - midnightStart()) / 1000;
      if (t >= 0) { waitingForMidnight = false; app.start(t); }
    }
    if (state === 'playing') {
      const wall = (wallNow() - midnightStart()) / 1000;
      if (live && wall >= 0 && wall < DURATION) {
        // Dhaka time leads; the sound is restarted if it has drifted
        clock.follow(wall);
        const audio = score.filmTime();
        if (audio !== null && Math.abs(audio - clock.time()) > 0.25 && now - resync > 4000) {
          resync = now;
          score.play(clock.time());
        }
      } else clock.follow(score.filmTime());
    }
    const t = stillTime();
    if (state === 'playing' && t >= DURATION) state = 'ended';
    renderer.renderFrame(t);
    ui?.update(t, state);
    panel?.(t, renderer);

    // step down one tier at a scene boundary if the last 45 frames were slow; never step up
    if (state !== 'playing') return;
    slow += Math.min(dt, 100);
    if (++count < 45) return;
    const average = slow / count;
    slow = 0;
    count = 0;
    let index = 0;
    while (index < SCENES.length - 1 && t >= SCENES[index].end) index++;
    if (index !== scene && average > 20 && tier < TIERS.length - 1) {
      renderer.setQuality(TIERS[++tier]);
      resize();
    }
    scene = index;
  }

  window.__renderFrame = (t) => renderer.renderFrame(t);
  window.__ready = true;
  requestAnimationFrame(loop);
}

function installExport(renderer: Renderer, score: ReturnType<typeof createScore>): void {
  const accum = document.createElement('canvas');
  const ctx = accum.getContext('2d', { alpha: false })!;
  window.__renderFrame = (t) => renderer.renderFrame(t);
  window.__exportFrame = (index, fps, samples) => {
    if (accum.width !== canvas.width || accum.height !== canvas.height) {
      accum.width = canvas.width;
      accum.height = canvas.height;
    }
    for (let k = 0; k < samples; k++) {
      renderer.renderFrame((index + (k / samples) * 0.5) / fps);
      ctx.globalAlpha = 1 / (k + 1); // running average
      ctx.drawImage(canvas, 0, 0);
    }
    ctx.globalAlpha = 1;
    drawCaption(ctx, index / fps, accum.width, accum.height);
    return new Promise((resolve) => accum.toBlob((b) => resolve(b!), 'image/jpeg', 0.97));
  };
  window.__renderScore = async (sampleRate) => {
    const buffer = await score.renderOffline(sampleRate);
    const left = buffer.getChannelData(0);
    const right = buffer.getChannelData(Math.min(1, buffer.numberOfChannels - 1));
    const pcm = new Int16Array(buffer.length * 2);
    for (let i = 0; i < buffer.length; i++) {
      pcm[i * 2] = Math.max(-1, Math.min(1, left[i])) * 32767;
      pcm[i * 2 + 1] = Math.max(-1, Math.min(1, right[i])) * 32767;
    }
    const bytes = new Uint8Array(pcm.buffer);
    let binary = '';
    for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(binary);
  };
}

function createDebugPanel(gl: WebGL2RenderingContext): (t: number, renderer: Renderer) => void {
  let calls = 0;
  let instances = 0;
  const arrays = gl.drawArrays.bind(gl);
  const instanced = gl.drawArraysInstanced.bind(gl);
  gl.drawArrays = (...a) => { calls++; arrays(...a); };
  gl.drawArraysInstanced = (mode, first, n, i) => { calls++; if (n > 4) instances += i; instanced(mode, first, n, i); };
  const el = document.createElement('pre');
  el.className = 'debug';
  document.body.append(el);
  let last = perfNow();
  return (t, renderer) => {
    const now = perfNow();
    const fps = 1000 / Math.max(1, now - last);
    last = now;
    el.textContent = `t ${t.toFixed(2)}\nfps ${fps.toFixed(0)}\ntier ${renderer.frame.quality.name} ${gl.drawingBufferWidth}x${gl.drawingBufferHeight}\ndraws ${calls}\nstars ${instances}`;
    calls = 0;
    instances = 0;
  };
}

function showPoster(): void {
  canvas.remove();
  const box = document.createElement('div');
  box.className = 'poster';
  const img = document.createElement('img');
  img.src = '/og.jpg';
  img.alt = 'Happy New Year 2027, stitched in light';
  const p = document.createElement('p');
  p.textContent = 'This film needs WebGL2. Please open it in a current browser.';
  box.append(img, p);
  document.body.append(box);
}

void boot();
