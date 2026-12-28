// Every shell of the cue sheet stays inside the frame at its widest point, using the film's own
// camera tracks and star velocities. The curtain at 51.0 is the only exception: it runs off the edges.
import { mat4, vec3, vec4 } from 'gl-matrix';
import { describe, expect, it } from 'vitest';
import type { ShellCue } from '../src/core/contracts';
import { smoothstep } from '../src/core/ease';
import { mulberry32 } from '../src/core/rng';
import { SHELLS } from '../src/film/cues';
import { BASE_DISTANCE, FOV, placeY, waterline } from '../src/film/layout';
import { cameraDistance, cameraLookY, cameraYaw } from '../src/film/timeline';
import { fitOf, shellStars } from '../src/fireworks';
import { PRESETS } from '../src/fireworks/presets';
import { wordSegments } from '../src/fireworks/words';

/** light below this share of full brightness is not counted as part of the shell's width */
const VISIBLE = 0.15;

function viewProj(t: number, aspect: number): mat4 {
  const portrait = aspect < 1;
  const dist = cameraDistance(t) * (portrait ? BASE_DISTANCE.portrait : BASE_DISTANCE.landscape);
  const lookY = placeY(cameraLookY(t), portrait);
  const yaw = cameraYaw(t);
  const proj = mat4.perspective(mat4.create(), FOV, aspect, 1, 2000);
  const view = mat4.lookAt(
    mat4.create(), vec3.fromValues(Math.sin(yaw) * dist, lookY, Math.cos(yaw) * dist),
    vec3.fromValues(0, lookY, 0), vec3.fromValues(0, 1, 0),
  );
  return mat4.multiply(mat4.create(), proj, view);
}

/** furthest visible point in clip space: 1 is the frame edge */
function widest(cue: ShellCue, aspect: number): { x: number; top: number; at: number } {
  const portrait = aspect < 1;
  const p = PRESETS[cue.preset];
  const set = shellStars(cue, portrait);
  const [cx, cy] = set.center;
  expect(p.word ? wordSegments(mulberry32(1), 1).length % 8 : 0).toBe(0);
  const floor = waterline(portrait);
  const out = { x: 0, top: -9, at: cue.t };
  const v = vec4.create();
  const word = p.word ? wordSegments(mulberry32(cue.seed), p.parts[0].v * fitOf(cue, portrait)) : null;
  const flight = (x: number, y: number, z: number, vx: number, vy: number, vz: number, t: number): [number, number, number] => {
    const e = (1 - Math.exp(-p.k * t)) / p.k;
    return [x + vx * e, y + vy * e - (p.g / p.k) * (t - e), z + vz * e];
  };
  // as drawStars does: a head start (lead), and an early crumble for shells with fadeBy
  const emberAt = cue.fadeBy === undefined ? 1e6 : cue.fadeBy - 1.3 - cue.t;
  for (let real = 0.05; real <= p.life * 1.15; real += 0.05) {
    if (cue.fadeBy !== undefined && cue.t + real >= cue.fadeBy) break;
    const age = word ? real : real + p.lead;
    const m = viewProj(cue.t + real, aspect);
    const see = ([x, raw, z]: [number, number, number]): void => {
      const y = word ? raw : raw - 4 * Math.max(age - emberAt, 0) ** 2;
      if (y < floor) return; // discarded by the shader
      vec4.transformMat4(v, vec4.set(v, x, y, z, 1), m);
      const nx = Math.abs(v[0] / v[3]);
      const ny = v[1] / v[3];
      if (nx > out.x) { out.x = nx; out.at = +(cue.t + real).toFixed(2); }
      if (ny > out.top) out.top = ny;
    };
    const open = p.openFrom + (1 - p.openFrom) * smoothstep(0.1, p.openTime, age);
    if (word) {
      const fade = (1 - smoothstep(0.68, 1, age / p.life)) * (0.08 + 0.92 * smoothstep(0.05, 0.9, age));
      if (age > p.life || fade < VISIBLE) continue;
      for (let i = 0; i < word.length; i += 8) {
        const e = (1 - Math.exp(-p.k * age)) / p.k;
        const drop = (p.g / p.k) * (age - e) * word[i + 7];
        see([cx + word[i] * e, cy + word[i + 1] * e - drop, 0]);
        see([cx + word[i + 2] * e, cy + word[i + 3] * e - drop, 0]);
      }
      continue;
    }
    for (let i = 0; i < set.count; i++) {
      const life = p.life * set.velocities[i * 4 + 3];
      if ((1 - smoothstep(0.62, 1, age / life)) * open < VISIBLE) continue;
      const vx = set.velocities[i * 4], vy = set.velocities[i * 4 + 1], vz = set.velocities[i * 4 + 2];
      const split = p.split * life;
      if (p.split === 0 || age <= split) { see(flight(cx, cy, 0, vx, vy, vz, age)); continue; }
      const [sx, sy, sz] = flight(cx, cy, 0, vx, vy, vz, split);
      const ek = Math.exp(-p.k * split);
      const ux = vx * ek, uy = vy * ek - (p.g / p.k) * (1 - ek), uz = vz * ek;
      for (let c = 0; c < 4; c++) {
        const a = Math.atan2(uy, ux) + Math.PI / 4 + (c * Math.PI) / 2;
        see(flight(sx, sy, sz, ux * 0.6 + Math.cos(a) * 17, uy * 0.6 + Math.sin(a) * 17, uz * 0.6, age - split));
      }
    }
  }
  return out;
}

const SCREENS = [
  { name: 'landscape 1920x1080', aspect: 1920 / 1080 },
  { name: 'portrait 1080x1920', aspect: 1080 / 1920 },
  { name: 'phone 390x844', aspect: 390 / 844 },
];

describe('shells stay inside the frame', () => {
  for (const screen of SCREENS) {
    it(screen.name, () => {
      const outside: string[] = [];
      for (const cue of SHELLS) {
        if (cue.t === 51) continue; // the curtain
        const w = widest(cue, screen.aspect);
        if (w.x > 1 || w.top > 1) {
          outside.push(`t=${cue.t} ${cue.preset} x=${cue.x.toFixed(0)}: side ${w.x.toFixed(2)}, top ${w.top.toFixed(2)} (at ${w.at})`);
        }
      }
      expect(outside).toEqual([]);
    });
  }
  it('the 51.0 curtain does run off the side edges', () => {
    for (const screen of SCREENS) {
      expect(Math.max(...SHELLS.filter((s) => s.t === 51).map((c) => widest(c, screen.aspect).x))).toBeGreaterThan(1);
    }
  });
});
