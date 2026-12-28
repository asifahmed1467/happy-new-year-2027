// Fireworks engine: star shells, word bursts, rockets, break flashes, comet fans, tap shells and smoke.
// Everything is a pure function of frame.t; all GPU resources are created in init().
import type { CometCue, Frame, Layer, PresetName, ShellCue, TapShell, ThreadName } from '../core/contracts';
import { THREADS } from '../core/colors';
import { mulberry32 } from '../core/rng';
import { COMETS, SHELLS } from '../film/cues';
import { BOATS, placeX, placeY, waterline } from '../film/layout';
import { createProgram, type Program } from '../gl/program';
import { PRESETS, type Part, type Preset } from './presets';
import { WORD_FLOATS, wordSegments } from './words';
import { STAR_FRAG, STAR_VERT } from './shaders/star';
import { ROCKET_FRAG, ROCKET_VERT } from './shaders/rocket';
import { FLASH_FRAG, FLASH_VERT } from './shaders/flash';
import { SMOKE_FRAG, SMOKE_VERT } from './shaders/smoke';
import { WORD_FRAG, WORD_VERT } from './shaders/word';

export const RISE = 1.6;
const SEGMENTS = 28;
const MAX_LIFE = 1.15;
const SMOKE_SPRITES = 8;
const SMOKE_LIFE = 5;

// the comet fan: 9 comets from a boat, spread over 70 degrees
const COMET = { stars: 9, spread: (70 * Math.PI) / 180, v: 55, k: 1, g: 9, life: 2.2, tail: 0.6, stitch: 1.2, width: 4.6, intensity: 2 };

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

/** how many shells of the same kind break together with this one (the three willows of the curtain) */
function companions(cue: ShellCue, cues: readonly ShellCue[]): number {
  let n = 0;
  for (const c of cues) if (c.t === cue.t && c.preset === cue.preset) n++;
  return Math.max(1, n);
}

/** landscape: the word fireworks sit a little inwards, so the orbiting camera keeps every letter in frame */
const centreX = (cue: ShellCue, portrait: boolean): number =>
  placeX(cue.x, portrait) * (!portrait && cue.preset === 'wordBurst' ? 0.9 : 1);
/** the curtain: several shells that break together are thrown wider */
const SPREAD = 1.25;
/** portrait: the two word fireworks are stacked, so that their words do not run into each other */
const centreY = (cue: ShellCue, portrait: boolean): number =>
  placeY(cue.y, portrait) + (portrait && cue.preset === 'wordBurst' ? (cue.x < 0 ? 22 : -20) : 0);

/** The stars of one shell, as pure data (the textile artist gathers the last willows into 2027 with it). */
export function shellStars(cue: ShellCue, portrait: boolean): StarSet {
  const p = PRESETS[cue.preset];
  const spread = companions(cue, SHELLS) > 1 ? SPREAD : 1;
  const r = mulberry32(cue.seed);
  const sets = p.parts.map((part) => velocities(part, r, spread));
  const all = new Float32Array(sets.reduce((n, s) => n + s.length, 0));
  sets.reduce((offset, s) => { all.set(s, offset); return offset + s.length; }, 0);
  return {
    velocities: all,
    count: all.length / 4,
    center: [centreX(cue, portrait), centreY(cue, portrait), 0],
    drag: p.k,
    gravity: p.g,
    life: p.life,
    birth: cue.t,
    tail: p.parts[0].tail,
  };
}

function velocities(part: Part, r: () => number, spread: number): Float32Array {
  const list: [number, number, number, number][] = [];
  for (let i = 0; i < part.stars; i++) {
    const [x, y, z] = part.pattern(i, part.stars, r, part.v * spread);
    list.push([x, y, z, 0.85 + (MAX_LIFE - 0.85) * r()]);
  }
  // shuffled, so that drawing only the first part (quality tiers) thins the shell evenly
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return new Float32Array(list.flat());
}

/** Summed light of all live shells and comets, LINEAR rgb. Tints the river, boats, lantern paper and low cloud. */
export function computeWorldLight(
  t: number, shells: readonly ShellCue[], out: Float32Array, comets: readonly CometCue[] = COMETS,
): void {
  let r = 0, g = 0, b = 0;
  for (let i = 0; i < shells.length; i++) {
    const cue = shells[i];
    const age = t - cue.t;
    const p = PRESETS[cue.preset];
    if (age < 0 || age > p.life) continue;
    const c = THREADS[cue.thread].main;
    const w = (p.light / 900) * p.intensity * 0.45 * Math.min(1, age * 4) * Math.pow(1 - age / p.life, 2);
    r += c[0] * w; g += c[1] * w; b += c[2] * w;
  }
  for (let i = 0; i < comets.length; i++) {
    const age = t - comets[i].t;
    if (age < 0 || age > COMET.life) continue;
    const c = THREADS[comets[i].thread].main;
    const w = 0.16 * Math.min(1, age * 4) * (1 - age / COMET.life);
    r += c[0] * w; g += c[1] * w; b += c[2] * w;
  }
  out[0] = r; out[1] = g; out[2] = b;
}

interface Stars { vao: WebGLVertexArrayObject; count: number; tail: number }
/** the GPU side of one shell */
interface Geometry { stars: Stars[]; word: { vao: WebGLVertexArrayObject; count: number } | null }
interface Shell { cue: ShellCue; preset: Preset; geo: Geometry; gain: number; together: number }
interface Comet { cue: CometCue; stars: Stars }

export function createFireworks(
  cues: readonly ShellCue[],
  comets: readonly CometCue[],
): { smoke: Layer; fireworks: Layer; tapShells: TapShell[] } {
  let gl: WebGL2RenderingContext;
  let star: Program;
  let word: Program;
  let rocket: Program;
  let flash: Program;
  let ribbon: WebGLBuffer;
  let plain: WebGLVertexArrayObject; // ribbon attribute only
  let shells: Shell[] = [];
  let fans: Comet[] = [];
  const tapGeometry = {} as Record<PresetName, Geometry>;
  const vaos: WebGLVertexArrayObject[] = [];
  const buffers: WebGLBuffer[] = [];
  const tapShells: TapShell[] = Array.from({ length: 6 }, () => ({ t: -1, x: 0, y: 0, preset: 'peony', thread: 'marigold' }));

  function attribute(data: Float32Array, location: number, size: number, stride: number, offset: number, divisor: number): void {
    const buffer = gl.createBuffer();
    buffers.push(buffer);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(location);
    gl.vertexAttribPointer(location, size, gl.FLOAT, false, stride * 4, offset * 4);
    gl.vertexAttribDivisor(location, divisor);
  }

  function newVao(): WebGLVertexArrayObject {
    const vao = gl.createVertexArray();
    vaos.push(vao);
    gl.bindVertexArray(vao);
    return vao;
  }

  /** `split` > 0 makes four instances per star, one for each crossette child */
  function starBuffers(vel: Float32Array, seed: number, tail: number, split: number): Stars {
    const each = split > 0 ? 4 : 1;
    const count = (vel.length / 4) * each;
    const all = new Float32Array(count * 4);
    const child = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const from = Math.floor(i / each) * 4;
      all.set(vel.subarray(from, from + 4), i * 4);
      child[i] = i % each;
    }
    const r = mulberry32(seed ^ 0x5eed);
    const seeds = new Float32Array(count * 4);
    for (let i = 0; i < seeds.length; i++) seeds[i] = r();
    const vao = newVao();
    gl.bindBuffer(gl.ARRAY_BUFFER, ribbon);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    attribute(all, 1, 4, 4, 0, 1);
    attribute(seeds, 2, 4, 4, 0, 1);
    attribute(child, 3, 1, 1, 0, 1);
    gl.bindVertexArray(null);
    return { vao, count, tail };
  }

  function geometry(name: PresetName, seed: number, spread: number): Geometry {
    const p = PRESETS[name];
    const r = mulberry32(seed);
    if (p.word) {
      const data = wordSegments(r, p.parts[0].v);
      const vao = newVao();
      attribute(data, 0, 4, WORD_FLOATS, 0, 1);
      // the second attribute shares the buffer just made
      gl.enableVertexAttribArray(1);
      gl.vertexAttribPointer(1, 3, gl.FLOAT, false, WORD_FLOATS * 4, 16);
      gl.vertexAttribDivisor(1, 1);
      gl.bindVertexArray(null);
      return { stars: [], word: { vao, count: data.length / WORD_FLOATS } };
    }
    return {
      stars: p.parts.map((part, i) => starBuffers(velocities(part, r, spread), seed + i * 7, part.tail, p.split)),
      word: null,
    };
  }

  function cometBuffers(cue: CometCue): Comet {
    const r = mulberry32(cue.seed);
    const vel = new Float32Array(COMET.stars * 4);
    for (let i = 0; i < COMET.stars; i++) {
      const a = (i / (COMET.stars - 1) - 0.5) * COMET.spread + (r() - 0.5) * 0.04;
      const v = COMET.v * (0.9 + 0.2 * r());
      vel.set([Math.sin(a) * v, Math.cos(a) * v, 0, 0.9 + 0.2 * r()], i * 4);
    }
    return { cue, stars: starBuffers(vel, cue.seed, COMET.tail, 0) };
  }

  // ------------------------------------------------------------------ per frame (no allocation below)

  function setColours(program: Program, thread: ThreadName): void {
    const th = THREADS[thread];
    gl.uniform3f(program.u('uHot'), th.hot[0], th.hot[1], th.hot[2]);
    gl.uniform3f(program.u('uThread'), th.main[0], th.main[1], th.main[2]);
    gl.uniform3f(program.u('uEmber'), th.ember[0] * 0.65, th.ember[1] * 0.65, th.ember[2] * 0.65);
  }

  function setCamera(program: Program, frame: Frame): void {
    program.use();
    gl.uniformMatrix4fv(program.u('uViewProj'), false, frame.camera.viewProj);
    gl.uniform2f(program.u('uResolution'), frame.viewport.width, frame.viewport.height);
    gl.uniform1f(program.u('uPxScale'), frame.viewport.pxScale);
    gl.uniform1f(program.u('uClipY'), frame.waterline);
  }

  function drawStars(
    frame: Frame, p: Preset, geo: Geometry, thread: ThreadName, x: number, y: number, age: number, gain: number,
    core = 0,
  ): void {
    if (age < 0 || age > p.life * MAX_LIFE || geo.word) return;
    gl.uniform3f(star.u('uCenter'), x, y, 0);
    gl.uniform1f(star.u('uAge'), age);
    gl.uniform1f(star.u('uLife'), p.life);
    gl.uniform1f(star.u('uDrag'), p.k);
    gl.uniform1f(star.u('uGravity'), p.g);
    gl.uniform1f(star.u('uWidth'), p.width);
    gl.uniform1f(star.u('uStitch'), p.stitch);
    gl.uniform1f(star.u('uSplit'), p.split);
    gl.uniform2f(star.u('uVScale'), 1, 1);
    gl.uniform1f(star.u('uCore'), core);
    gl.uniform2f(star.u('uOpen'), p.openFrom, p.openTime);
    gl.uniform1f(star.u('uTwinkle'), frame.reducedMotion ? 0 : p.twinkle);
    gl.uniform1f(star.u('uIntensity'), p.intensity * gain * frame.levels.fireworks);
    setColours(star, thread);
    for (let i = 0; i < geo.stars.length; i++) {
      const s = geo.stars[i];
      const each = p.split > 0 ? 4 : 1;
      const count = Math.max(1, Math.floor((s.count / each) * frame.quality.stars)) * each;
      gl.uniform1f(star.u('uTail'), s.tail);
      gl.bindVertexArray(s.vao);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, (SEGMENTS + 1) * 2, count);
    }
  }

  function drawComet(frame: Frame, c: Comet): void {
    const age = frame.t - c.cue.t;
    if (age < 0 || age > COMET.life * 1.1) return;
    const portrait = frame.viewport.portrait;
    const boats = portrait ? BOATS.portrait : BOATS.landscape;
    const boat = boats[c.cue.boat % boats.length];
    gl.uniform3f(star.u('uCenter'), boat.x, frame.waterline, boat.z);
    gl.uniform1f(star.u('uAge'), age);
    gl.uniform1f(star.u('uLife'), COMET.life);
    gl.uniform1f(star.u('uDrag'), COMET.k);
    gl.uniform1f(star.u('uGravity'), COMET.g);
    gl.uniform1f(star.u('uWidth'), COMET.width);
    gl.uniform1f(star.u('uStitch'), COMET.stitch);
    gl.uniform1f(star.u('uSplit'), 0);
    // portrait: a taller, narrower fan
    gl.uniform2f(star.u('uVScale'), portrait ? 0.7 : 1, portrait ? 1.5 : 1);
    gl.uniform2f(star.u('uOpen'), 0.7, 0.6);
    gl.uniform1f(star.u('uCore'), 0);
    gl.uniform1f(star.u('uTwinkle'), 0);
    gl.uniform1f(star.u('uIntensity'), COMET.intensity * frame.levels.fireworks);
    gl.uniform1f(star.u('uTail'), c.stars.tail);
    setColours(star, c.cue.thread);
    gl.bindVertexArray(c.stars.vao);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, (SEGMENTS + 1) * 2, c.stars.count);
  }

  function drawWord(
    frame: Frame, p: Preset, geo: Geometry, thread: ThreadName, x: number, y: number, age: number,
  ): void {
    if (age < 0 || age > p.life || !geo.word) return;
    gl.uniform3f(word.u('uCenter'), x, y, 0);
    gl.uniform1f(word.u('uAge'), age);
    gl.uniform1f(word.u('uLife'), p.life);
    gl.uniform1f(word.u('uDrag'), p.k);
    gl.uniform1f(word.u('uGravity'), p.g);
    gl.uniform1f(word.u('uWidth'), p.width);
    gl.uniform1f(word.u('uStitch'), p.stitch);
    gl.uniform1f(word.u('uIntensity'), p.intensity * frame.levels.fireworks);
    setColours(word, thread);
    gl.bindVertexArray(geo.word.vao);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, geo.word.count);
  }

  function drawRocket(frame: Frame, cue: ShellCue): void {
    const age = frame.t - (cue.t - RISE);
    if (age < 0 || age > RISE + 0.35) return;
    const portrait = frame.viewport.portrait;
    const th = THREADS.marigold;
    const x = centreX(cue, portrait);
    gl.uniform3f(rocket.u('uFrom'), x * 0.82, waterline(portrait), 0);
    gl.uniform3f(rocket.u('uTo'), x, centreY(cue, portrait), 0);
    gl.uniform1f(rocket.u('uAge'), age);
    gl.uniform1f(rocket.u('uRise'), RISE);
    gl.uniform1f(rocket.u('uSeed'), cue.seed % 100);
    gl.uniform1f(rocket.u('uIntensity'), 1.1 * frame.levels.fireworks);
    gl.uniform3f(rocket.u('uHot'), th.hot[0], th.hot[1], th.hot[2]);
    gl.uniform3f(rocket.u('uThread'), th.main[0], th.main[1], th.main[2]);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, (SEGMENTS + 1) * 2);
  }

  function drawFlash(frame: Frame, p: Preset, thread: ThreadName, x: number, y: number, age: number, gain: number): void {
    if (age < 0 || age >= 0.18) return;
    const th = THREADS[thread];
    const a = 1 - age / 0.18;
    const k = a * a * (p.light > 300 ? 0.7 : 0.35) * gain * frame.levels.fireworks;
    gl.uniform3f(flash.u('uCenter'), x, y, 0);
    gl.uniform1f(flash.u('uRadiusPx'), frame.viewport.height * 0.05);
    gl.uniform3f(flash.u('uColor'), th.hot[0] * k, th.hot[1] * k * 0.92, th.hot[2] * k * 0.8);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  /** a viewer tapping quickly must not strobe: no flash within 0.34 s of another tap's flash */
  function crowded(slot: TapShell): boolean {
    for (let i = 0; i < tapShells.length; i++) {
      const o = tapShells[i];
      if (o !== slot && o.t >= 0 && o.t < slot.t && slot.t - o.t < 0.34) return true;
    }
    return false;
  }

  const fireworks: Layer = {
    reflects: true,
    init(context) {
      gl = context;
      vaos.length = 0;
      buffers.length = 0;
      star = createProgram(gl, STAR_VERT, STAR_FRAG, 'star');
      word = createProgram(gl, WORD_VERT, WORD_FRAG, 'word');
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
      plain = newVao();
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
      gl.bindVertexArray(null);
      shells = cues.map((cue): Shell => {
        const together = companions(cue, cues);
        return {
          cue,
          preset: PRESETS[cue.preset],
          geo: geometry(cue.preset, cue.seed, together > 1 ? SPREAD : 1),
          // shells that break together share the light, so that gold does not burn to white
          gain: together > 1 ? 0.85 / Math.sqrt(together) : 1,
          together,
        };
      });
      fans = comets.map(cometBuffers);
      (Object.keys(PRESETS) as PresetName[]).forEach((name, i) => { tapGeometry[name] = geometry(name, 9000 + i * 13, 1); });
    },
    draw(frame) {
      const { t } = frame;
      const portrait = frame.viewport.portrait;

      setCamera(rocket, frame);
      gl.bindVertexArray(plain);
      for (let i = 0; i < shells.length; i++) if (shells[i].cue.rocket !== false) drawRocket(frame, shells[i].cue);

      setCamera(star, frame);
      for (let i = 0; i < shells.length; i++) {
        const s = shells[i];
        // portrait squeezes the three curtain willows on top of each other: hold them back further
        const gain = portrait && s.together > 1 ? s.gain * 0.75 : s.gain;
        drawStars(frame, s.preset, s.geo, s.cue.thread, centreX(s.cue, portrait), centreY(s.cue, portrait), t - s.cue.t, gain,
          s.together > 1 ? 16 : 0);
      }
      for (let i = 0; i < fans.length; i++) drawComet(frame, fans[i]);
      for (let i = 0; i < tapShells.length; i++) {
        const s = tapShells[i];
        if (s.t < 0) continue;
        drawStars(frame, PRESETS[s.preset], tapGeometry[s.preset], s.thread, s.x, s.y, t - s.t, 1);
      }

      setCamera(word, frame);
      for (let i = 0; i < shells.length; i++) {
        const s = shells[i];
        drawWord(frame, s.preset, s.geo, s.cue.thread, centreX(s.cue, portrait), centreY(s.cue, portrait), t - s.cue.t);
      }
      for (let i = 0; i < tapShells.length; i++) {
        const s = tapShells[i];
        if (s.t >= 0) drawWord(frame, PRESETS[s.preset], tapGeometry[s.preset], s.thread, s.x, s.y, t - s.t);
      }

      if (!frame.reducedMotion) {
        setCamera(flash, frame);
        gl.bindVertexArray(plain);
        for (let i = 0; i < shells.length; i++) {
          const s = shells[i];
          if (s.cue.rocket === false) continue; // its partner already flashes
          // the dense finale flashes softer
          const gain = (s.cue.t >= 47 ? 0.5 : 1) / s.together;
          drawFlash(frame, s.preset, s.cue.thread, centreX(s.cue, portrait), centreY(s.cue, portrait), t - s.cue.t, gain);
        }
        for (let i = 0; i < tapShells.length; i++) {
          const s = tapShells[i];
          if (s.t >= 0 && !crowded(s)) drawFlash(frame, PRESETS[s.preset], s.thread, s.x, s.y, t - s.t, 0.8);
        }
      }
      gl.bindVertexArray(null);
    },
    dispose() {
      vaos.forEach((v) => gl.deleteVertexArray(v));
      buffers.forEach((b) => gl.deleteBuffer(b));
      vaos.length = 0;
      buffers.length = 0;
      shells = [];
      fans = [];
      gl.deleteBuffer(ribbon);
      star.dispose();
      word.dispose();
      rocket.dispose();
      flash.dispose();
    },
  };

  // ------------------------------------------------------------------ smoke

  let haze: Program;
  let empty: WebGLVertexArrayObject;

  function drawSmoke(frame: Frame, p: Preset, thread: ThreadName, seed: number, x: number, y: number, age: number, gain: number): void {
    if (age <= 0 || age >= SMOKE_LIFE) return;
    const th = THREADS[thread];
    // peak opacity 0.06, shared by overlapping sprites
    const a = 0.045 * gain * Math.min(1, p.light / 500) * Math.min(1, age / 0.7)
      * Math.pow(1 - age / SMOKE_LIFE, 1.5) * frame.levels.fireworks;
    gl.uniform3f(haze.u('uCenter'), x, y, -2);
    gl.uniform1f(haze.u('uAge'), age);
    gl.uniform1f(haze.u('uSeed'), seed % 97);
    gl.uniform1f(haze.u('uSpread'), Math.min(18, (p.parts[0].v / p.k) * 0.6));
    gl.uniform3f(
      haze.u('uColor'),
      (th.ember[0] * 0.7 + th.main[0] * 0.3) * a,
      (th.ember[1] * 0.7 + th.main[1] * 0.3) * a,
      (th.ember[2] * 0.7 + th.main[2] * 0.3) * a,
    );
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, SMOKE_SPRITES);
  }

  const smoke: Layer = {
    reflects: false,
    init(context) {
      haze = createProgram(context, SMOKE_VERT, SMOKE_FRAG, 'smoke');
      empty = context.createVertexArray();
    },
    draw(frame) {
      const portrait = frame.viewport.portrait;
      haze.use();
      gl.uniformMatrix4fv(haze.u('uViewProj'), false, frame.camera.viewProj);
      gl.bindVertexArray(empty);
      for (let i = 0; i < shells.length; i++) {
        const s = shells[i];
        if (s.cue.rocket === false || s.cue.preset === 'count') continue;
        drawSmoke(frame, s.preset, s.cue.thread, s.cue.seed, centreX(s.cue, portrait), centreY(s.cue, portrait), frame.t - s.cue.t, s.gain);
      }
      for (let i = 0; i < tapShells.length; i++) {
        const s = tapShells[i];
        if (s.t >= 0) drawSmoke(frame, PRESETS[s.preset], s.thread, i * 31, s.x, s.y, frame.t - s.t, 1);
      }
      gl.bindVertexArray(null);
    },
    dispose() {
      gl.deleteVertexArray(empty);
      haze.dispose();
    },
  };

  return { smoke, fireworks, tapShells };
}
