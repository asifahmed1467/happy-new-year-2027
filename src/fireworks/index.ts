// Fireworks engine. Stage 1 draws rockets, break flashes and star shells.
import type { CometCue, Frame, Layer, ShellCue, TapShell } from '../core/contracts';
import { THREADS } from '../core/colors';
import { mulberry32 } from '../core/rng';
import { placeX, placeY, waterline } from '../film/layout';
import { createProgram, type Program } from '../gl/program';
import { PRESETS, type Preset } from './presets';
import { STAR_FRAG, STAR_VERT } from './shaders/star';
import { ROCKET_FRAG, ROCKET_VERT } from './shaders/rocket';
import { FLASH_FRAG, FLASH_VERT } from './shaders/flash';

export const RISE = 1.6;
const SEGMENTS = 28;
const MAX_LIFE = 1.15;

export interface StarSet {
  /** xyz = velocity, w = life multiplier */
  velocities: Float32Array;
  count: number;
  center: [number, number, number];
  drag: number;
  gravity: number;
  life: number;
  birth: number;
  tail: number;
}

/** The stars of one shell, as pure data (the textile artist gathers the last willows into 2027 with it). */
export function shellStars(cue: ShellCue, portrait: boolean): StarSet {
  const p = PRESETS[cue.preset];
  return {
    velocities: velocities(cue, p),
    count: p.stars,
    center: [placeX(cue.x, portrait), placeY(cue.y, portrait), 0],
    drag: p.k,
    gravity: p.g,
    life: p.life,
    birth: cue.t,
    tail: p.tail,
  };
}

function velocities(cue: ShellCue, p: Preset): Float32Array {
  const r = mulberry32(cue.seed);
  const list: [number, number, number, number][] = [];
  for (let i = 0; i < p.stars; i++) {
    const [x, y, z] = p.pattern(i, p.stars, r, p.v);
    list.push([x, y, z, 0.85 + (MAX_LIFE - 0.85) * r()]);
  }
  // shuffled, so that drawing only the first part (quality tiers) thins the shell evenly
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return new Float32Array(list.flat());
}

/** Summed light of all live shells, LINEAR rgb. Tints the river, boats, lantern paper and low cloud. */
export function computeWorldLight(t: number, shells: readonly ShellCue[], out: Float32Array): void {
  let r = 0, g = 0, b = 0;
  for (let i = 0; i < shells.length; i++) {
    const cue = shells[i];
    const age = t - cue.t;
    const p = PRESETS[cue.preset];
    if (age < 0 || age > p.life) continue;
    const c = THREADS[cue.thread].main;
    const w = (p.stars / 900) * p.intensity * 0.45 * Math.min(1, age * 12) * Math.pow(1 - age / p.life, 2);
    r += c[0] * w; g += c[1] * w; b += c[2] * w;
  }
  out[0] = r; out[1] = g; out[2] = b;
}

interface Shell {
  cue: ShellCue;
  preset: Preset;
  vao: WebGLVertexArrayObject;
  buffers: WebGLBuffer[];
}

export function createFireworks(
  cues: readonly ShellCue[],
  _comets: readonly CometCue[],
): { smoke: Layer; fireworks: Layer; tapShells: TapShell[] } {
  let gl: WebGL2RenderingContext;
  let star: Program;
  let rocket: Program;
  let flash: Program;
  let ribbon: WebGLBuffer;
  let plain: WebGLVertexArrayObject; // ribbon attribute only
  let shells: Shell[] = [];

  function build(cue: ShellCue): Shell {
    const preset = PRESETS[cue.preset];
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, ribbon);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    const vel = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, vel);
    gl.bufferData(gl.ARRAY_BUFFER, velocities(cue, preset), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 0, 0);
    gl.vertexAttribDivisor(1, 1);
    const r = mulberry32(cue.seed ^ 0x5eed);
    const seeds = new Float32Array(preset.stars * 4);
    for (let i = 0; i < seeds.length; i++) seeds[i] = r();
    const seed = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, seed);
    gl.bufferData(gl.ARRAY_BUFFER, seeds, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 0, 0);
    gl.vertexAttribDivisor(2, 1);
    gl.bindVertexArray(null);
    return { cue, preset, vao, buffers: [vel, seed] };
  }

  function drawStars(frame: Frame, s: Shell): void {
    const { cue, preset: p } = s;
    const age = frame.t - cue.t;
    if (age < 0 || age > p.life * MAX_LIFE) return;
    const portrait = frame.viewport.portrait;
    const th = THREADS[cue.thread];
    gl.uniform3f(star.u('uCenter'), placeX(cue.x, portrait), placeY(cue.y, portrait), 0);
    gl.uniform1f(star.u('uAge'), age);
    gl.uniform1f(star.u('uLife'), p.life);
    gl.uniform1f(star.u('uDrag'), p.k);
    gl.uniform1f(star.u('uGravity'), p.g);
    gl.uniform1f(star.u('uTail'), p.tail);
    gl.uniform1f(star.u('uWidth'), p.width);
    gl.uniform1f(star.u('uStitch'), p.stitch);
    gl.uniform1f(star.u('uTwinkle'), p.twinkle);
    gl.uniform1f(star.u('uIntensity'), p.intensity * frame.levels.fireworks);
    gl.uniform3f(star.u('uHot'), th.hot[0], th.hot[1], th.hot[2]);
    gl.uniform3f(star.u('uThread'), th.main[0], th.main[1], th.main[2]);
    gl.uniform3f(star.u('uEmber'), th.ember[0] * 0.65, th.ember[1] * 0.65, th.ember[2] * 0.65);
    gl.bindVertexArray(s.vao);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, (SEGMENTS + 1) * 2, Math.max(1, Math.floor(p.stars * frame.quality.stars)));
  }

  function drawRocket(frame: Frame, cue: ShellCue): void {
    const age = frame.t - (cue.t - RISE);
    if (age < 0 || age > RISE + 0.35) return;
    const portrait = frame.viewport.portrait;
    const th = THREADS.marigold;
    const x = placeX(cue.x, portrait);
    const y = placeY(cue.y, portrait);
    gl.uniform3f(rocket.u('uFrom'), x * 0.82, waterline(portrait), 0);
    gl.uniform3f(rocket.u('uTo'), x, y, 0);
    gl.uniform1f(rocket.u('uAge'), age);
    gl.uniform1f(rocket.u('uRise'), RISE);
    gl.uniform1f(rocket.u('uSeed'), cue.seed % 100);
    gl.uniform1f(rocket.u('uIntensity'), 1.1 * frame.levels.fireworks);
    gl.uniform3f(rocket.u('uHot'), th.hot[0], th.hot[1], th.hot[2]);
    gl.uniform3f(rocket.u('uThread'), th.main[0], th.main[1], th.main[2]);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, (SEGMENTS + 1) * 2);
  }

  function drawFlash(frame: Frame, cue: ShellCue): void {
    const age = frame.t - cue.t;
    if (age < 0 || age >= 0.18 || frame.reducedMotion) return;
    const portrait = frame.viewport.portrait;
    const th = THREADS[cue.thread];
    const a = 1 - age / 0.18;
    const k = a * a * (PRESETS[cue.preset].stars > 300 ? 0.7 : 0.35) * frame.levels.fireworks;
    gl.uniform3f(flash.u('uCenter'), placeX(cue.x, portrait), placeY(cue.y, portrait), 0);
    gl.uniform1f(flash.u('uRadiusPx'), frame.viewport.height * 0.05);
    gl.uniform3f(flash.u('uColor'), th.hot[0] * k, th.hot[1] * k * 0.92, th.hot[2] * k * 0.8);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  const fireworks: Layer = {
    reflects: true,
    init(context) {
      gl = context;
      star = createProgram(gl, STAR_VERT, STAR_FRAG, 'star');
      rocket = createProgram(gl, ROCKET_VERT, ROCKET_FRAG, 'rocket');
      flash = createProgram(gl, FLASH_VERT, FLASH_FRAG, 'flash');
      const data = new Float32Array((SEGMENTS + 1) * 4);
      for (let i = 0; i <= SEGMENTS; i++) {
        const s = Math.pow(i / SEGMENTS, 1.6);
        data.set([s, -1, s, 1], i * 4);
      }
      ribbon = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, ribbon);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      plain = gl.createVertexArray();
      gl.bindVertexArray(plain);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      gl.bindVertexArray(null);
      shells = cues.map(build);
    },
    draw(frame) {
      const { viewport: vp, camera } = frame;

      rocket.use();
      gl.uniformMatrix4fv(rocket.u('uViewProj'), false, camera.viewProj);
      gl.uniform2f(rocket.u('uResolution'), vp.width, vp.height);
      gl.uniform1f(rocket.u('uPxScale'), vp.pxScale);
      gl.uniform1f(rocket.u('uClipY'), frame.waterline);
      gl.bindVertexArray(plain);
      for (let i = 0; i < shells.length; i++) if (shells[i].cue.rocket !== false) drawRocket(frame, shells[i].cue);

      star.use();
      gl.uniformMatrix4fv(star.u('uViewProj'), false, camera.viewProj);
      gl.uniform2f(star.u('uResolution'), vp.width, vp.height);
      gl.uniform1f(star.u('uPxScale'), vp.pxScale);
      gl.uniform1f(star.u('uClipY'), frame.waterline);
      for (let i = 0; i < shells.length; i++) drawStars(frame, shells[i]);

      flash.use();
      gl.uniformMatrix4fv(flash.u('uViewProj'), false, camera.viewProj);
      gl.uniform2f(flash.u('uResolution'), vp.width, vp.height);
      gl.bindVertexArray(plain);
      for (let i = 0; i < shells.length; i++) drawFlash(frame, shells[i].cue);
      gl.bindVertexArray(null);
    },
    dispose() {
      for (const s of shells) {
        gl.deleteVertexArray(s.vao);
        s.buffers.forEach((b) => gl.deleteBuffer(b));
      }
      shells = [];
      gl.deleteBuffer(ribbon);
      gl.deleteVertexArray(plain);
      star.dispose();
      rocket.dispose();
      flash.dispose();
    },
  };

  const smoke: Layer = { reflects: false, init() {}, draw() {}, dispose() {} };
  const tapShells: TapShell[] = Array.from({ length: 6 }, () => ({ t: -1, x: 0, y: 0, preset: 'peony', thread: 'marigold' }));
  return { smoke, fireworks, tapShells };
}
