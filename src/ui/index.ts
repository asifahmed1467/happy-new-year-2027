// Start screen, Midnight mode, controls, end card and the closing wish.
// update() runs every frame: it compares with what is on screen and writes only when something changes.
import { CONFIG } from '../config';
import { wallNow } from '../core/clock';
import type { AppApi, FilmState, UiHandle } from '../core/contracts';
import { DURATION, MIDNIGHT_T } from '../core/contracts';
import { GLYPHS } from '../core/glyphs';
import { parseNames } from './names';

const WISH_T = 59.2;
const HIDE_MS = 2500;

type Intro = 'begin' | 'countdown' | 'armed' | 'join';

const ICONS = {
  play: '<path d="M8 5l11 7-11 7z"/>',
  pause: '<path d="M8 5v14M16 5v14"/>',
  sound: '<path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M17 8.5a5 5 0 010 7M19.5 6a8.5 8.5 0 010 12"/>',
  muted: '<path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M17 9.5l5 5M22 9.5l-5 5"/>',
  full: '<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/>',
  small: '<path d="M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5"/>',
};

const icon = (name: keyof typeof ICONS): string =>
  `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">${ICONS[name]}</svg>`;

/** one stitched line that sews itself, led by the needle's point of light */
function thread(animate: boolean): string {
  const d = 'M12 46C70 8 128 78 204 44S322 14 372 40S470 76 588 30';
  const times = 'dur="9s" repeatCount="indefinite" calcMode="spline" keyTimes="0;0.72;1" keySplines=".4 0 .5 1;0 0 1 1"';
  return `<svg class="thread" viewBox="0 0 600 90" aria-hidden="true" focusable="false">
    <mask id="sewn" maskUnits="userSpaceOnUse" x="0" y="0" width="600" height="90">
      <path d="${d}" pathLength="1000" fill="none" stroke="#fff" stroke-width="16" stroke-dasharray="1000 1000">
        ${animate ? `<animate attributeName="stroke-dashoffset" values="1000;0;0" ${times}/>` : ''}
      </path>
    </mask>
    <path class="stitch" d="${d}" mask="url(#sewn)"/>
    ${animate ? `<circle class="needle" r="3.5"><animateMotion path="${d}" keyPoints="0;1;1" ${times}/></circle>` : ''}
  </svg>`;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, parent: Element, text = ''): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.className = className;
  if (text) node.textContent = text;
  parent.append(node);
  return node;
}

function button(className: string, parent: Element, label: string, html = ''): HTMLButtonElement {
  const b = el('button', className, parent);
  b.type = 'button';
  b.setAttribute('aria-label', label);
  if (html) b.innerHTML = html; // constant icon markup only
  else b.textContent = label;
  return b;
}

/** a number drawn in the film's own stitched strokes */
function digits(parent: Element, unit: string): { box: HTMLElement; set(value: number): void } {
  const box = el('div', 'count-group', parent);
  const row = el('div', 'count-digits', box);
  el('span', 'count-unit', box, unit);
  const paths = [0, 1].map(() => {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '-8 -8 116 156');
    svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('class', 'stitch');
    svg.append(path);
    row.append(svg);
    return path;
  });
  let shown = -1;
  return {
    box,
    set(value) {
      if (value === shown) return;
      shown = value;
      paths[0].setAttribute('d', GLYPHS[String(Math.floor(value / 10) % 10)]);
      paths[1].setAttribute('d', GLYPHS[String(value % 10)]);
    },
  };
}

export function createUI(app: AppApi): UiHandle {
  const live = new URLSearchParams(location.search).get('live') === '1';
  const startMs = Date.parse(CONFIG.midnight) - MIDNIGHT_T * 1000; // wall-clock time of film t = 0
  const canFullscreen = !!document.fullscreenEnabled;

  const root = el('div', app.reducedMotion ? 'ui still' : 'ui', document.body);

  // ------------------------------------------------------------------ start screen
  const intro = el('div', 'intro', root);
  const introButton = el('button', 'intro-button', intro);
  introButton.type = 'button';
  const count = el('span', 'count', introButton);
  count.setAttribute('role', 'timer');
  const groups = ['days', 'hours', 'min', 'sec'].map((unit) => digits(count, unit));
  const line = el('span', 'intro-thread', introButton);
  line.innerHTML = thread(!app.reducedMotion); // constant markup only
  const headline = el('span', 'intro-main', introButton);
  const small = el('span', 'intro-small', introButton);

  // the film starts untouched, so the flashing-light notice and the way to get sound sit over it
  const hint = el('p', 'hint', root);
  let shownHint = '';

  // ------------------------------------------------------------------ the closing wish
  const wish = el('div', 'wish', root);
  el('p', 'wish-line', wish, CONFIG.wish);
  const bn = el('p', 'wish-bn', wish, CONFIG.wishBn);
  bn.lang = 'bn';
  const nameLine = el('p', 'wish-names', wish);
  const toName = el('span', 'name', nameLine);
  const fromName = el('span', 'name', nameLine);
  const renderNames = (): void => {
    const { to, from } = parseNames(location.hash, CONFIG);
    toName.textContent = to ? `For ${to}` : '';
    fromName.textContent = from ? `From ${from}` : '';
  };
  renderNames();
  addEventListener('hashchange', renderNames);

  // ------------------------------------------------------------------ end card
  const end = el('div', 'end', root);
  const row = el('div', 'end-row', end);
  const replay = button('text-button', row, 'Replay');
  const copy = button('text-button', row, 'Copy link');
  el('p', 'end-hint', end, 'Tap the sky');

  // ------------------------------------------------------------------ controls
  const controls = el('div', 'controls', root);
  controls.setAttribute('role', 'group');
  controls.setAttribute('aria-label', 'Film controls');
  const playButton = button('icon-button', controls, 'Pause', icon('pause'));
  const muteButton = button('icon-button', controls, 'Mute sound', icon('sound'));
  const fullButton = button('icon-button', controls, 'Enter full screen', icon('full'));
  fullButton.hidden = !canFullscreen;

  const announce = el('div', 'sr-only', root);
  announce.setAttribute('aria-live', 'polite');

  // ------------------------------------------------------------------ actions
  let introMode: Intro | null = null;

  const setIntro = (mode: Intro): void => {
    if (mode === introMode) return;
    introMode = mode;
    intro.dataset.mode = mode;
    headline.textContent =
      mode === 'countdown' ? 'Tap to wake the sound'
      : mode === 'armed' ? 'Ready. Keep this page open.'
      : mode === 'join' ? 'It is happening now. Tap to join.'
      : 'Tap to begin';
    small.textContent =
      mode === 'countdown' || mode === 'armed'
        ? 'The film starts by itself at 23:59:30, Dhaka time. Contains flashing light.'
        : 'Best with sound. Contains flashing light.';
    introButton.setAttribute('aria-label', `${headline.textContent} ${small.textContent}`);
  };

  /** which start screen fits the clock, and the digits on it */
  const tickIntro = (): void => {
    if (!live) { setIntro('begin'); return; }
    const since = (wallNow() - startMs) / 1000;
    if (since >= DURATION) setIntro('begin');
    else if (since >= 0) setIntro('join');
    else {
      if (introMode !== 'armed') setIntro('countdown');
      const left = Math.ceil(-since);
      const days = Math.floor(left / 86400);
      groups[0].box.hidden = days === 0;
      groups[0].set(Math.min(99, days));
      groups[1].set(Math.floor(left / 3600) % 24);
      groups[2].set(Math.floor(left / 60) % 60);
      groups[3].set(left % 60);
    }
  };

  const begin = (): void => {
    tickIntro();
    if (introMode === 'armed') return;
    if (introMode === 'countdown') {
      app.arm();
      setIntro('armed');
    } else if (introMode === 'join') app.start((wallNow() - startMs) / 1000);
    else app.start(0);
  };

  const togglePlay = (): void => {
    const state = app.state();
    if (state === 'playing') app.pause();
    else if (state === 'paused') app.play();
    else if (state === 'ended') app.replay();
  };
  const toggleMute = (): void => {
    const muted = !app.isMuted();
    app.setMuted(muted);
    muteButton.innerHTML = icon(muted ? 'muted' : 'sound');
    muteButton.setAttribute('aria-label', muted ? 'Unmute sound' : 'Mute sound');
  };
  const toggleFullscreen = (): void => {
    if (!canFullscreen) return;
    if (document.fullscreenElement) void document.exitFullscreen();
    else void document.documentElement.requestFullscreen().catch(() => {});
  };

  let hideTimer = 0;
  const reveal = (): void => {
    controls.classList.add('show');
    clearTimeout(hideTimer);
    hideTimer = window.setTimeout(() => controls.classList.remove('show'), HIDE_MS);
  };

  let copyTimer = 0;
  const copyLink = async (): Promise<void> => {
    const url = location.origin + location.pathname + location.hash;
    let done = false;
    try {
      await navigator.clipboard.writeText(url);
      done = true;
    } catch {
      const box = el('textarea', 'sr-only', document.body);
      box.value = url;
      box.select();
      done = document.execCommand('copy');
      box.remove();
    }
    if (!done) { prompt('Copy this link', url); return; }
    copy.textContent = 'Link copied';
    copy.setAttribute('aria-label', 'Link copied');
    clearTimeout(copyTimer);
    copyTimer = window.setTimeout(() => {
      copy.textContent = 'Copy link';
      copy.setAttribute('aria-label', 'Copy link');
    }, 2000);
  };

  introButton.addEventListener('click', begin);
  playButton.addEventListener('click', () => { togglePlay(); reveal(); });
  muteButton.addEventListener('click', () => { toggleMute(); reveal(); });
  fullButton.addEventListener('click', () => { toggleFullscreen(); reveal(); });
  replay.addEventListener('click', () => app.replay());
  copy.addEventListener('click', () => void copyLink());
  document.addEventListener('fullscreenchange', () => {
    const full = !!document.fullscreenElement;
    fullButton.innerHTML = icon(full ? 'small' : 'full');
    fullButton.setAttribute('aria-label', full ? 'Leave full screen' : 'Enter full screen');
  });
  addEventListener('pointermove', reveal);
  addEventListener('pointerdown', reveal);
  app.canvas.addEventListener('pointerdown', (e) => {
    if (e.button === 0 && app.state() === 'ended') app.tap(e.clientX, e.clientY);
  });
  addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
    const key = e.key.toLowerCase();
    if (key === ' ') {
      if (e.target instanceof HTMLButtonElement) return; // the button handles it
      e.preventDefault();
      if (app.state() === 'waiting') begin();
      else togglePlay();
    } else if (key === 'm') toggleMute();
    else if (key === 'f') toggleFullscreen();
    else if (key === 'r' && app.state() !== 'waiting') app.replay();
    else if (key !== 'tab') return;
    reveal();
  });

  // ------------------------------------------------------------------ per frame
  let shownState: FilmState | null = null;
  let shownEnd = false;
  let shownWish = false;
  let announced = false;

  hint.hidden = true;
  tickIntro();

  return {
    update(t, state) {
      if (state !== shownState) {
        shownState = state;
        root.dataset.state = state;
        const playing = state === 'playing';
        playButton.innerHTML = icon(playing ? 'pause' : 'play');
        playButton.setAttribute('aria-label', playing ? 'Pause' : 'Play');
      }
      if (state === 'waiting') tickIntro();
      const text =
        state !== 'playing' ? ''
        : !app.hasSound() && !app.isMuted() ? 'Tap anywhere for sound. Contains flashing light.'
        : t < 6 ? 'Contains flashing light.'
        : '';
      if (text !== shownHint) {
        shownHint = text;
        hint.textContent = text;
        hint.hidden = !text;
      }
      // a tab hidden after the end leaves the film 'paused' past 60: keep the end card
      const ended = state === 'ended' || (state === 'paused' && t >= DURATION);
      if (ended !== shownEnd) {
        shownEnd = ended;
        root.classList.toggle('ended', ended);
        app.canvas.classList.toggle('tappable', ended);
      }
      const wishing = state !== 'waiting' && t >= WISH_T;
      if (wishing !== shownWish) {
        shownWish = wishing;
        root.classList.toggle('wishing', wishing);
      }
      if (!announced && state === 'playing' && t >= MIDNIGHT_T) {
        announced = true;
        announce.textContent = 'Happy New Year 2027';
      }
    },
  };
}
