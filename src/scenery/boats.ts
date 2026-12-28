// Three nouka on the water with their lamps; also the needle of Scenes 1 and 2 and its one ring,
// which lie on top of the river.
import { mat4, vec3 } from 'gl-matrix';
import { CONFIG } from '../config';
import type { Frame, Layer } from '../core/contracts';
import { clamp, sample, smoothstep } from '../core/ease';
import { createStitchSet, type StitchLine, type StitchSet, type Vec3 } from '../gl/stitch';
import { BOATS } from '../film/layout';
import { citySx, citySy, NEEDLE } from './city';
import { domedHouse, manzil, town } from './cityShapes';
import { createSprites, GLOW, lanternHush, light, litStyle, RICE, WOOD, type SpriteStyle, type Sprites } from './common';
import { LAMP } from './palette';

const SEWN: [number, number][] = [[8.0, 9.0], [10.7, 11.6], [12.1, 13.0]];
/** the lamp's place in boat coordinates */
export const LAMP_AT = { x: 3.6, y: 3.7 };
/** depth of the point where the needle touches the water */
const TOUCH_Z = 12;

function boat(sew: [number, number]): StitchLine[] {
  const lines: StitchLine[] = [];
  const add = (pts: [number, number, number][], weight = 1): void => {
    lines.push({ pts, weight, sew });
  };
  const curve = (f: (u: number) => Vec3, weight: number): void => {
    add(Array.from({ length: 25 }, (_, i) => f((i / 24) * 2 - 1)), weight);
  };
  // gunwales and keel: both ends sweep up
  for (const z of [1.1, -1.1]) curve((u) => [u * 7, 1.25 + 1.9 * u * u * u * u, z * (1 - u * u)], z > 0 ? 1.2 : 0.55);
  curve((u) => [u * 6.2, 0.2 + 2.95 * Math.pow(Math.abs(u), 5), 0], 1);
  curve((u) => [u * 6.6, 0.75 + 2.2 * u * u * u * u, 1.0 * (1 - u * u)], 0.45);
  for (const s of [1, -1]) add([[s * 6.2, 3.15, 0], [s * 7, 3.15, 0], [s * 7.5, 3.8, 0]], 0.9);
  // the chhoi: a hooped bamboo cabin
  const hoop = (x: number, weight: number): void => {
    add(Array.from({ length: 13 }, (_, i): [number, number, number] => {
      const a = (i / 12) * Math.PI;
      return [x, 1.3 + Math.sin(a) * 1.8, Math.cos(a) * 1.05];
    }), weight);
    add([[x - 0.45, 1.3, 1], [x - 0.3, 2.4, 0.75], [x, 3.1, 0], [x + 0.3, 2.4, -0.75]], weight * 0.5);
  };
  hoop(-2.6, 0.85); hoop(-1.0, 0.55); hoop(0.6, 0.85);
  add([[-2.9, 3.0, 0], [-1, 3.25, 0], [0.9, 3.0, 0]], 0.9);
  // lamp post and oar
  add([[LAMP_AT.x, 1.4, 0], [LAMP_AT.x, LAMP_AT.y - 0.3, 0]], 0.8);
  add([[-4.6, 3.3, 0.2], [-7.6, 0.1, 1.2]], 0.6);
  return lines;
}

export function createBoats(): Layer {
  let boats: StitchSet[] = [];
  let thread: StitchSet, ring: StitchSet;
  let lamp: Sprites, one: Sprites;
  const profile = new Float32Array(200); // roof height of the city at x = index - 100
  const model = mat4.create();
  const move = vec3.create();
  const scale = vec3.create();
  const boatStyle = litStyle(3.4, 0.9);
  const threadStyle = litStyle(2.6, 0.02, RICE.hot);
  const ringStyle = litStyle(3, 0.1, RICE.hot);
  const lampStyle: SpriteStyle = { shape: GLOW, color: LAMP, intensity: 0 };
  const needleStyle: SpriteStyle = { shape: GLOW, color: RICE.hot, intensity: 0, clipWater: false };

  function point(frame: Frame, x: number, y: number, z: number, size: number, intensity: number): void {
    needleStyle.x = x;
    needleStyle.y = y;
    needleStyle.z = z;
    needleStyle.size = size;
    needleStyle.intensity = intensity;
    one.draw(frame, needleStyle);
  }

  /** where the needle is while it sews (6 s on) */
  function sewingAt(frame: Frame, t: number, out: Float32Array): void {
    const portrait = frame.viewport.portrait;
    const x = sample(NEEDLE, t);
    const i = clamp(x + 100, 0, 198);
    const k = Math.floor(i);
    const roof = profile[k] + (profile[k + 1] - profile[k]) * (i - k);
    const bob = frame.reducedMotion ? 0 : Math.sin(t * 13) * 1.3;
    const lift = smoothstep(6.0, 6.7, t); // leaving the water
    out[0] = x * citySx(portrait) * lift;
    out[1] = frame.waterline + (roof + 1.2 + bob) * citySy(portrait) * lift + Math.sin(Math.PI * lift) * 3;
    out[2] = TOUCH_Z * (1 - lift);
  }
  const at = new Float32Array(3);

  function needle(frame: Frame): void {
    const t = frame.t;
    if (t > 14) return;
    const portrait = frame.viewport.portrait;
    const wl = frame.waterline;
    const fall = portrait ? 58 : 27;
    if (t < 3.0) {
      const u = clamp((t - 0.4) / 2.6);
      const x = 0.012 * Math.sin((1 - u) * 9) * fall;
      point(frame, x, wl + (1 - u) * fall, TOUCH_Z, 1.3, 2.2 * smoothstep(0, 0.8, t));
      point(frame, x, wl + (1 - u) * fall, TOUCH_Z, 0.35, 5 * smoothstep(0, 0.8, t));
    } else if (t < 6) {
      // resting on the water, glowing
      const flash = Math.exp(-(t - 3) * 3.5);
      point(frame, 0, wl + 0.25, TOUCH_Z, 1.4 + 2.5 * flash, 1.0 + 1.6 * flash);
      point(frame, 0, wl + 0.25, TOUCH_Z, 0.35, 3);
    } else {
      const fade = 1 - smoothstep(13.3, 13.9, t);
      for (let i = 9; i >= 0; i--) {
        const past = t - i * 0.035;
        if (past < 6) continue;
        sewingAt(frame, past, at);
        const k = 1 - i / 10;
        point(frame, at[0], at[1], at[2], i === 0 ? 1.4 : 0.55 * k + 0.15, (i === 0 ? 2.4 : 1.6 * k * k) * fade);
      }
      sewingAt(frame, t, at);
      point(frame, at[0], at[1], at[2], 0.35, 6 * fade);
    }
    // the single thread it trails
    const left = 1 - smoothstep(3.2, 5.6, t);
    if (left > 0 && t > 0.4) {
      mat4.fromTranslation(model, vec3.set(move, 0, wl, TOUCH_Z));
      mat4.scale(model, model, vec3.set(scale, fall, fall, fall));
      threadStyle.model = model;
      threadStyle.stitch = 1.05 / fall;
      threadStyle.clipWater = false;
      threadStyle.hot = RICE.hot;
      thread.draw(frame, light(threadStyle, RICE.main, frame, 0.45 * left));
    }
    // one ring spreads on the still water
    if (t > 3 && frame.pass === 'main') {
      const age = t - 3;
      const r = 1 + 17 * (1 - Math.exp(-age / 1.5));
      const a = Math.exp(-age * 0.75) * (1 - smoothstep(5.0, 6.0, t));
      mat4.fromTranslation(model, vec3.set(move, 0, wl + 0.03, TOUCH_Z));
      mat4.scale(model, model, vec3.set(scale, r, 1, r));
      ringStyle.model = model;
      ringStyle.stitch = 1.2 / r;
      ringStyle.clipWater = false;
      ring.draw(frame, light(ringStyle, RICE.main, frame, 1.1 * a));
    }
  }

  return {
    reflects: true,
    init(gl) {
      boats = SEWN.map((s) => createStitchSet(gl, boat(s)));
      lamp = createSprites(gl, [[0, 0, 0, 1, 1, 0, 0]]);
      one = createSprites(gl, [[0, 0, 0, 1, 1, 0, 0]]);
      // one thread from high above down to the water (unit height)
      thread = createStitchSet(gl, [{
        pts: Array.from({ length: 41 }, (_, i): Vec3 => {
          const y = 1 - i / 40;
          return [0.012 * Math.sin(y * 9), y, 0];
        }),
        sew: [0.4, 3.0],
      }]);
      ring = createStitchSet(gl, [{
        pts: Array.from({ length: 97 }, (_, i): Vec3 => {
          const a = (i / 96) * Math.PI * 2;
          return [Math.cos(a), 0, Math.sin(a)];
        }),
      }]);
      const blocks = [town(), CONFIG.skyline === 'dhaka' ? manzil() : domedHouse()];
      profile.fill(3);
      for (const b of blocks) {
        for (const line of b.lines) {
          for (let i = 1; i < line.pts.length; i++) {
            const a = line.pts[i - 1], c = line.pts[i];
            for (let j = 0; j <= 20; j++) {
              const x = a[0] + ((c[0] - a[0]) * j) / 20, y = a[1] + ((c[1] - a[1]) * j) / 20;
              const k = Math.round(x + 100);
              for (let n = Math.max(0, k - 2); n <= Math.min(199, k + 2); n++) profile[n] = Math.max(profile[n], y);
            }
          }
        }
      }
      // soften the steps
      for (let pass = 0; pass < 4; pass++) {
        for (let i = 1; i < 199; i++) profile[i] = (profile[i - 1] + 2 * profile[i] + profile[i + 1]) / 4;
      }
    },
    draw(frame) {
      const t = frame.t;
      needle(frame);
      // dimmed while the tower holds the stage
      const level = frame.levels.scenery * (1 - 0.7 * frame.levels.tower) * lanternHush(t);
      if (level <= 0.001 || t < SEWN[0][0]) return;
      const places = frame.viewport.portrait ? BOATS.portrait : BOATS.landscape;
      for (let i = 0; i < 3; i++) {
        const p = places[i];
        const still = frame.reducedMotion ? 0 : 1;
        const bob = still * 0.16 * Math.sin(t * 1.4 + i * 2.1);
        const roll = still * 0.045 * Math.sin(t * 1.1 + i * 1.7);
        mat4.fromTranslation(model, vec3.set(move, p.x, frame.waterline + bob, p.z));
        mat4.rotateY(model, model, p.yaw);
        mat4.rotateZ(model, model, roll);
        boatStyle.model = model;
        boats[i].draw(frame, light(boatStyle, WOOD, frame, 0.42 * level));
        const on = smoothstep(SEWN[i][1] - 0.2, SEWN[i][1] + 0.4, t);
        if (on <= 0) continue;
        const m = model as Float32Array;
        lampStyle.x = m[0] * LAMP_AT.x + m[4] * LAMP_AT.y + m[12];
        lampStyle.y = m[1] * LAMP_AT.x + m[5] * LAMP_AT.y + m[13];
        lampStyle.z = m[2] * LAMP_AT.x + m[6] * LAMP_AT.y + m[14];
        const flicker = 1 + still * 0.08 * Math.sin(t * 7.3 + i * 4) * Math.sin(t * 3.1 + i);
        lampStyle.size = 2.2;
        lampStyle.intensity = 0.35 * on * level * flicker;
        lamp.draw(frame, lampStyle);
        lampStyle.size = 0.45;
        lampStyle.intensity = 1.8 * on * level * flicker;
        lamp.draw(frame, lampStyle);
      }
    },
    dispose() {
      boats.forEach((b) => b.dispose());
      thread.dispose(); ring.dispose(); lamp.dispose(); one.dispose();
    },
  };
}
