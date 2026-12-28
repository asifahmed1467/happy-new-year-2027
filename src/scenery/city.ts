// The stitched riverbank: sewn on by the needle from left to right (6-13.5 s), windows lit behind it.
import { mat4, vec3 } from 'gl-matrix';
import { CONFIG } from '../config';
import type { Frame, Layer } from '../core/contracts';
import { clamp, sample, smoothstep, track } from '../core/ease';
import { mulberry32 } from '../core/rng';
import { createStitchSet, type StitchLine, type StitchSet } from '../gl/stitch';
import { createSprites, lanternHush, light, litStyle, MARIGOLD, WINDOW, type SpriteStyle, type Sprites } from './common';
import { domedHouse, dotRoofs, farTowers, manzil, town, type Block } from './cityShapes';

/** where the sewing needle is (landscape x) at each time */
export const NEEDLE = track([[6.4, -52], [8, -40], [10, -14], [12, 26], [13.4, 84]]);

function timeAt(x: number): number {
  let lo = 6.4, hi = 13.4;
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2;
    if (sample(NEEDLE, mid) < x) lo = mid; else hi = mid;
  }
  return lo;
}

function sewn(b: Block): StitchLine[] {
  return b.lines.map((p, i): StitchLine => {
    let min = Infinity, max = -Infinity;
    for (const q of p.pts) { min = Math.min(min, q[0]); max = Math.max(max, q[0]); }
    const start = timeAt(min) + (i % 5) * 0.02;
    return { pts: p.pts, weight: p.w, sew: [start, Math.max(start + 0.45, timeAt(max) + 0.2)] };
  });
}

function windowRows(b: Block): number[][] {
  const rnd = mulberry32(b.windows.length + 5);
  return b.windows.map(([x, y, w, h]) => [x, y, 0, w, h, timeAt(x) + 0.35 + rnd() * 0.5, rnd()]);
}

/** portrait squeezes the city so that the whole riverbank still reads */
export const citySx = (portrait: boolean): number => (portrait ? 0.7 : 1);
export const citySy = (portrait: boolean): number => (portrait ? 1.1 : 1);

export function createCity(): { farTowers: Layer; skyline: Layer } {
  const model = mat4.create();
  const move = vec3.create();
  const scale = vec3.create();
  const place = (frame: Frame, offsetX: number): mat4 => {
    const p = frame.viewport.portrait;
    mat4.fromTranslation(model, vec3.set(move, offsetX * citySx(p), frame.waterline, 0));
    return mat4.scale(model, model, vec3.set(scale, citySx(p), citySy(p), 1));
  };
  const windowStyle: SpriteStyle = { shape: WINDOW, color: MARIGOLD.main, intensity: 0 };
  const windows = (frame: Frame, sprites: Sprites, offsetX: number, intensity: number): void => {
    const p = frame.viewport.portrait;
    windowStyle.scaleX = citySx(p);
    windowStyle.scaleY = citySy(p);
    windowStyle.x = offsetX * citySx(p);
    windowStyle.y = frame.waterline;
    windowStyle.intensity = intensity;
    sprites.draw(frame, windowStyle);
  };

  let far: StitchSet, farWin: Sprites, roofs: StitchSet;
  const farStyle = litStyle(2.6, 1.0);
  const roofStyle = litStyle(3, 0.55);
  const farLayer: Layer = {
    reflects: true,
    init(gl) {
      const b = farTowers();
      far = createStitchSet(gl, sewn(b));
      farWin = createSprites(gl, windowRows(b));
      roofs = createStitchSet(gl, dotRoofs());
    },
    draw(frame) {
      const level = frame.levels.scenery;
      const dhaka = level * frame.levels.dhaka * lanternHush(frame.t);
      if (dhaka > 0.001) {
        light(farStyle, MARIGOLD.main, frame, 0.07 * dhaka, 0.1);
        farStyle.model = place(frame, 0);
        farStyle.clipWater = false;
        far.draw(frame, farStyle);
        windows(frame, farWin, 0, 0.09 * dhaka);
      }
      const tower = frame.levels.tower * level;
      if (tower > 0) {
        light(roofStyle, MARIGOLD.main, frame, 0.3 * tower);
        roofStyle.model = place(frame, 0);
        roofs.draw(frame, roofStyle);
      }
    },
    dispose() { far.dispose(); farWin.dispose(); roofs.dispose(); },
  };

  let rest: StitchSet, restWin: Sprites, main: StitchSet, mainWin: Sprites;
  const style = litStyle(3.4, 1.05);
  const skyline: Layer = {
    reflects: true,
    init(gl) {
      const t = town();
      const m = CONFIG.skyline === 'dhaka' ? manzil() : domedHouse();
      rest = createStitchSet(gl, sewn(t));
      restWin = createSprites(gl, windowRows(t));
      main = createStitchSet(gl, sewn(m));
      mainWin = createSprites(gl, windowRows(m));
    },
    draw(frame) {
      const t = frame.t;
      const level = frame.levels.scenery * frame.levels.dhaka * lanternHush(t);
      if (level <= 0.001 || t < 6.3) return;
      // the palace steps out of the tower's way
      const aside = -17 * smoothstep(39.2, 40.6, clamp(t, 0, 60)) * (1 - smoothstep(46.4, 47.3, t));
      light(style, MARIGOLD.main, frame, 0.35 * level);
      style.model = place(frame, 0);
      rest.draw(frame, style);
      windows(frame, restWin, 0, 0.42 * level);
      style.model = place(frame, aside);
      main.draw(frame, style);
      windows(frame, mainWin, aside, 0.42 * level);
    },
    dispose() { rest.dispose(); restWin.dispose(); main.dispose(); mainWin.dispose(); },
  };
  return { farTowers: farLayer, skyline };
}
