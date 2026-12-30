// Two fireworks that open into pictures: the map of Bangladesh, and HAPPY NEW YEAR FROM ASIF.
// Sparks burst from a point, turn, fly into the shape and are then sewn over in thread.
// Everything is computed from t; nothing is updated per frame.
import { mat4 } from 'gl-matrix';
import type { Frame } from '../core/contracts';
import { THREADS, type Rgb } from '../core/colors';
import { smoothstep } from '../core/ease';
import { sampleStrokes, type Point } from '../core/glyphs';
import { mulberry32, type Rng } from '../core/rng';
import { createProgram, type Program } from '../gl/program';
import { createStitchSet, type StitchLine, type StitchSet, type StitchStyle } from '../gl/stitch';
import { block, stitched } from './text';

const VERT = `#version 300 es
precision highp float;
layout(location=0) in vec4 aTarget; // point, unit tangent
layout(location=1) in vec4 aSeed;   // burst angle 0..1, burst radius 0..1, two randoms
uniform mat4 uViewProj;
uniform vec2 uResolution, uOrigin, uFrom;
uniform float uPxScale, uScale, uT, uStart, uEnd, uRadius, uDrop;
out vec2 vP; out float vLen; out float vLum; out float vHot;

vec2 target(){ return uOrigin + aTarget.xy * uScale; }
vec2 place(float t){
  float age = max(t - uStart, 0.0);
  float angle = aSeed.x * 6.2831853;
  float reach = uRadius * (0.35 + 0.65 * sqrt(aSeed.y)) * (1.0 - exp(-4.0 * age));
  vec2 burst = uFrom + vec2(cos(angle), sin(angle)) * reach - vec2(0.0, 2.0 * age * age);
  float u = smoothstep(0.15 + 0.25 * aSeed.z, 0.85 + 0.4 * aSeed.w, age);
  // the sparks swing round on their way in, so they arrive along curves
  vec2 way = target() - burst;
  vec2 p = burst + way * u + vec2(-way.y, way.x) * 0.22 * sin(u * 3.14159265);
  float d = max(t - uEnd - 0.4 * aSeed.z, 0.0);
  return p + vec2((aSeed.w - 0.5) * 5.0 * d, -uDrop * d * d);
}
vec2 screen(vec2 p, out float w){
  vec4 c = uViewProj * vec4(p, 0.0, 1.0);
  w = c.w;
  return c.xy / c.w * uResolution * 0.5;
}
void main(){
  float along = float(gl_VertexID >> 1);
  float side = (gl_VertexID & 1) == 1 ? 1.0 : -1.0;
  float age = uT - uStart;
  float w, unused;
  vec2 head = screen(place(uT), w);
  vec2 tail = screen(place(uT - 0.05), unused);
  float speed = length(head - tail);
  // at rest a spark is a short stitch along its stroke
  float rest = 1.0 - smoothstep(2.0 * uPxScale, 26.0 * uPxScale, speed);
  vec2 s0 = screen(target() + aTarget.zw * uScale * 6.0, unused);
  vec2 s1 = screen(target() - aTarget.zw * uScale * 6.0, unused);
  vec2 half_ = (s0 - s1) * 0.5;
  vec2 a = mix(head, head + half_, rest);
  vec2 b = mix(tail, head - half_, rest);
  float len = length(a - b);
  vec2 dir = len > 1e-3 ? (a - b) / len : vec2(1.0, 0.0);
  float wide = max(mix(4.5, 5.0, rest) * uPxScale, 1.3);
  vec2 pos = mix(a, b, along) + dir * (along < 0.5 ? 1.0 : -1.0) * wide + vec2(-dir.y, dir.x) * side * wide;
  gl_Position = age < 0.0 || uT > uEnd + 1.6 ? vec4(2.0, 2.0, 2.0, 1.0)
    : vec4(pos / (uResolution * 0.5) * w, 0.0, w);
  float halfW = wide * 0.5;
  vP = vec2(along * len + (along < 0.5 ? -wide : wide), side * wide) / halfW;
  vLen = len / halfW;
  float twinkle = 0.75 + 0.25 * sin(uT * (6.0 + 10.0 * aSeed.z) + aSeed.w * 40.0);
  // once the thread is sewn over them the sparks only shimmer
  float settled = 1.0 - 0.6 * smoothstep(1.2, 1.9, age);
  float leaving = 1.0 - smoothstep(0.3, 1.2, uT - uEnd - 0.4 * aSeed.z);
  vLum = smoothstep(0.0, 0.12, age) * twinkle * settled * leaving;
  vHot = exp(-max(age, 0.0) * 3.0);
}`;

const FRAG = `#version 300 es
precision highp float;
in vec2 vP; in float vLen; in float vLum; in float vHot;
uniform vec3 uMain, uHot;
out vec4 outColor;
void main(){
  float d = length(vec2(vP.x - clamp(vP.x, 0.0, vLen), vP.y));
  float body = 1.0 - smoothstep(0.45, 1.25, d);
  outColor = vec4(mix(uMain, uHot, vHot) * body * vLum * 1.3, 1.0);
}`;

/** one colour of thread inside a picture */
interface Part { thread: StitchSet; vao: WebGLVertexArrayObject; buffer: WebGLBuffer; count: number; color: Rgb; hot: Rgb; width: number; glow: number }

interface Picture {
  start: number;
  end: number;
  parts: Part[];
  /** size of the shape in its own units (centred on 0, 0) */
  width: number;
  height: number;
}

interface Source {
  color: Rgb; hot: Rgb; width: number; glow: number;
  lines: StitchLine[];
  /** where the sparks come to rest, and how many */
  strokes: Point[][];
  sparks: number;
}

export interface Pictures {
  draw(frame: Frame, halfW: number, halfH: number, lookY: number): void;
  dispose(): void;
}

// ------------------------------------------------------------------ the map

/** longitude, latitude: a simplified border, clockwise from the north-west tip */
const BORDER: Point[] = [
  [88.35, 26.48], [88.5, 26.63], [88.7, 26.3], [88.9, 26.25], [88.95, 26.45], [89.08, 26.38], [89.1, 26.05],
  [89.35, 26.01], [89.6, 26.22], [89.85, 25.95], [89.82, 25.3], [90.1, 25.22], [90.4, 25.15], [90.65, 25.18],
  [91.0, 25.17], [91.45, 25.15], [91.95, 25.17], [92.2, 25.08], [92.48, 24.98], [92.45, 24.83], [92.25, 24.88],
  [92.18, 24.55], [92.05, 24.38], [91.88, 24.33], [91.75, 24.22], [91.55, 24.08], [91.35, 24.1], [91.22, 23.9],
  [91.15, 23.6], [91.3, 23.28], [91.42, 23.05], [91.55, 23.0], [91.6, 23.22], [91.75, 23.28], [91.83, 23.08],
  [91.95, 23.45], [92.05, 23.68], [92.28, 23.72], [92.37, 23.25], [92.42, 22.9], [92.55, 22.15], [92.62, 21.98],
  [92.6, 21.3], [92.38, 21.45], [92.2, 21.3], [92.27, 20.95], [92.33, 20.72], [92.12, 21.05], [91.98, 21.45],
  [91.9, 21.85], [91.82, 22.25], [91.65, 22.45], [91.48, 22.72], [91.25, 22.82], [91.05, 22.62], [90.85, 22.75],
  [90.62, 23.05], [90.6, 22.8], [90.78, 22.4], [90.55, 22.12], [90.35, 21.9], [90.12, 21.83], [89.98, 22.08],
  [89.85, 21.82], [89.68, 21.92], [89.52, 21.72], [89.34, 21.85], [89.12, 21.68], [89.0, 21.95], [89.05, 22.18],
  [88.95, 22.5], [88.9, 22.85], [88.75, 23.22], [88.72, 23.48], [88.57, 23.65], [88.76, 23.9], [88.71, 24.22],
  [88.35, 24.35], [88.06, 24.5], [88.0, 24.7], [88.15, 24.92], [88.45, 25.18], [88.9, 25.2], [88.8, 25.5],
  [88.45, 25.55], [88.25, 25.8], [88.12, 26.05], [88.35, 26.48],
];
/** glyph units per degree of latitude; longitude is narrowed by cos 23.7 degrees */
const DEGREE = 100;
const onMap = ([lon, lat]: Point): Point => [(lon - 90.31) * DEGREE * 0.916, (lat - 23.68) * DEGREE];
const DISC = { x: -14, y: 6, r: 82 };

function inside(x: number, y: number, poly: Point[]): boolean {
  let odd = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ax, ay] = poly[i], [bx, by] = poly[j];
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) odd = !odd;
  }
  return odd;
}

/** a line sewn on during [a, b] and unpicked at the end of its picture */
const sewn = (pts: Point[], a: number, b: number, end: number, weight = 1): StitchLine => ({
  pts: pts.map(([x, y]): [number, number, number] => [x, y, 0]), sew: [a, b], unpick: [end + 0.1, end + 0.9], weight,
});

function map(start: number, end: number): Source[] {
  const green = THREADS.green;
  const red = THREADS.vermilion;
  const gold = THREADS.marigold;
  const border = BORDER.map(onMap);
  // green cross-stitch fill, sewn from the north down, leaving room for the red disc
  const fill: StitchLine[] = [];
  const step = 19, arm = 4.6;
  const top = Math.max(...border.map((p) => p[1]));
  const bottom = Math.min(...border.map((p) => p[1]));
  for (let y = top - step / 2; y > bottom; y -= step) {
    for (let x = -240; x < 240; x += step) {
      if (!inside(x, y, border) || Math.hypot(x - DISC.x, y - DISC.y) < DISC.r + step / 2) continue;
      if (![-arm, arm].every((d) => inside(x + d, y + d, border) && inside(x + d, y - d, border))) continue;
      const a = start + 0.85 + (1 - (y - bottom) / (top - bottom)) * 0.7;
      fill.push(sewn([[x - arm, y - arm], [x + arm, y + arm]], a, a + 0.1, end, 0.55));
      fill.push(sewn([[x - arm, y + arm], [x + arm, y - arm]], a + 0.06, a + 0.16, end, 0.55));
    }
  }
  const rings: Point[][] = [1, 0.82, 0.64, 0.46, 0.28, 0.12].map((k) =>
    Array.from({ length: 49 }, (_, i): Point => {
      const a = (i / 48) * Math.PI * 2;
      return [DISC.x + Math.cos(a) * DISC.r * k, DISC.y + Math.sin(a) * DISC.r * k];
    }));
  return [
    { color: gold.main, hot: gold.hot, width: 11, glow: 1.15, lines: stitched([border], [start + 0.75, start + 1.6], [end + 0.1, end + 0.9]), strokes: [border], sparks: 700 },
    { color: green.main, hot: green.hot, width: 7, glow: 0.9, lines: fill, strokes: fill.map((l) => l.pts.map(([x, y]): Point => [x, y])), sparks: 380 },
    { color: red.main, hot: red.hot, width: 10, glow: 1.0, lines: rings.map((r, i) => sewn(r, start + 1.0 + i * 0.1, start + 1.55 + i * 0.1, end)), strokes: rings, sparks: 420 },
  ];
}

// ------------------------------------------------------------------ the greeting

/** `rows` of [text, baseline offset, size], all centred */
function words(rows: [string, number, number][]): Point[][] {
  return rows.flatMap(([text, y, k]) =>
    block(text).strokes.map((s) => s.map(([px, py]): Point => [px * k, py * k + y])));
}

function greeting(
  start: number, end: number, strokes: Point[][], thread: 'marigold' | 'pink', sparks: number,
): Source[] {
  const th = THREADS[thread];
  const sew: [number, number] = [start + 0.75, start + 1.65];
  const unpick: [number, number] = [end + 0.1, end + 0.8];
  return [{
    color: th.main, hot: th.hot, width: 8, glow: 1.0,
    lines: [...stitched(strokes, sew, unpick), ...stitched(strokes, sew, unpick, [5, -5], 0.45)],
    strokes, sparks,
  }];
}

// ------------------------------------------------------------------ drawing

export function createPictures(gl: WebGL2RenderingContext): Pictures {
  const program: Program = createProgram(gl, VERT, FRAG, 'pictures');
  const model = mat4.create();
  const style: StitchStyle = { color: THREADS.rice.main, hot: THREADS.rice.hot, intensity: 1, width: 8, stitch: 1, model, clipWater: false };

  function part(s: Source, rnd: Rng): Part {
    const s4 = sampleStrokes(s.strokes, s.sparks * 4);
    const data = new Float32Array(s.sparks * 8);
    for (let i = 0; i < s.sparks; i++) {
      const a = s4[i * 4], m = s4[i * 4 + 2], b = s4[i * 4 + 3];
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      data.set([m[0], m[1], (b[0] - a[0]) / l, (b[1] - a[1]) / l, rnd(), rnd(), rnd(), rnd()], i * 8);
    }
    // shuffled, so that a lower quality tier thins the picture evenly
    for (let i = s.sparks - 1; i > 0; i--) {
      const j = Math.floor(rnd() * (i + 1));
      const tmp = data.slice(i * 8, i * 8 + 8);
      data.copyWithin(i * 8, j * 8, j * 8 + 8);
      data.set(tmp, j * 8);
    }
    const vao = gl.createVertexArray();
    const buffer = gl.createBuffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    for (let loc = 0; loc < 2; loc++) {
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 4, gl.FLOAT, false, 32, loc * 16);
      gl.vertexAttribDivisor(loc, 1);
    }
    gl.bindVertexArray(null);
    return { thread: createStitchSet(gl, s.lines), vao, buffer, count: s.sparks, color: s.color, hot: s.hot, width: s.width, glow: s.glow };
  }

  function picture(start: number, end: number, sources: Source[], seed: number): Picture {
    const rnd = mulberry32(seed);
    const all = sources.flatMap((s) => s.strokes.flat());
    const span = (i: 0 | 1): number => 2 * Math.max(...all.map((p) => Math.abs(p[i])));
    return { start, end, width: span(0), height: span(1), parts: sources.map((s) => part(s, rnd)) };
  }

  // the map opens just after midnight; the greeting stands either side of the tower
  const bangladesh = picture(35.3, 38.3, map(35.3, 38.3), 1971);
  const wide = [
    picture(41.4, 46.5, greeting(41.4, 46.5, words([['HAPPY', 95, 1], ['NEW YEAR', -95, 1]]), 'marigold', 900), 11),
    picture(42.4, 46.5, greeting(42.4, 46.5, words([['FROM', 130, 0.95], ['ASIF', -75, 1.75]]), 'pink', 800), 12),
  ];
  const tall = [
    picture(41.4, 46.5, greeting(41.4, 46.5, words([['HAPPY', 95, 1], ['NEW YEAR', -95, 1]]), 'marigold', 900), 11),
    picture(42.4, 46.5, greeting(42.4, 46.5, words([['FROM', 110, 0.9], ['ASIF', -90, 1.6]]), 'pink', 800), 12),
  ];

  /** centre at world (x, y), `s` world units per picture unit, bursting from (fx, fy) */
  function show(frame: Frame, p: Picture, x: number, y: number, s: number, fx: number, fy: number, radius: number): void {
    const t = frame.t;
    if (t < p.start || t > p.end + 1.6) return;
    const dim = 1 - smoothstep(p.end + 0.3, p.end + 1.0, t);
    for (let i = 0; i < p.parts.length; i++) {
      const part = p.parts[i];
      program.use();
      gl.uniformMatrix4fv(program.u('uViewProj'), false, frame.camera.viewProj);
      gl.uniform2f(program.u('uResolution'), frame.viewport.width, frame.viewport.height);
      gl.uniform2f(program.u('uOrigin'), x, y);
      gl.uniform2f(program.u('uFrom'), fx, fy);
      gl.uniform1f(program.u('uPxScale'), frame.viewport.pxScale);
      gl.uniform1f(program.u('uScale'), s);
      gl.uniform1f(program.u('uT'), t);
      gl.uniform1f(program.u('uStart'), p.start);
      gl.uniform1f(program.u('uEnd'), p.end);
      gl.uniform1f(program.u('uRadius'), radius);
      gl.uniform1f(program.u('uDrop'), radius * 0.9);
      gl.uniform3f(program.u('uMain'), part.color[0], part.color[1], part.color[2]);
      gl.uniform3f(program.u('uHot'), part.hot[0], part.hot[1], part.hot[2]);
      gl.bindVertexArray(part.vao);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, Math.max(1, Math.floor(part.count * frame.quality.stars)));
      gl.bindVertexArray(null);

      model[0] = s; model[5] = s; model[10] = s; model[12] = x; model[13] = y;
      style.color = part.color;
      style.hot = part.hot;
      style.intensity = part.glow * dim;
      style.width = part.width;
      style.stitch = 9; // picture units
      part.thread.draw(frame, style);
    }
  }

  return {
    draw(frame, halfW, halfH, lookY) {
      const t = frame.t;
      if (t < 35.3 || t > 47.7) return;
      const portrait = frame.viewport.portrait;

      const height = Math.min(halfH * (portrait ? 1.05 : 1.3), (halfW * 2 * 0.86 * bangladesh.height) / bangladesh.width);
      const my = lookY + halfH * (portrait ? 0.24 : 0.22);
      show(frame, bangladesh, 0, my, height / bangladesh.height, 0, my, height * 0.75);

      for (let i = 0; i < 2; i++) {
        const p = (portrait ? tall : wide)[i];
        const x = portrait ? 0 : (i ? 1 : -1) * halfW * 0.56;
        const y = lookY + halfH * (portrait ? (i ? 0.3 : 0.68) : 0.3);
        const width = portrait ? halfW * 2 * 0.82 : halfW * 0.7;
        // the second block of the portrait layout is narrower text: never taller than the first
        const s = Math.min(width / p.width, (halfH * 0.34) / (p.height || 1) * (portrait ? 1 : 1.5));
        show(frame, p, x, y, s, x, y, halfH * 0.42);
      }
    },
    dispose() {
      for (const p of [bangladesh, ...wide, ...tall]) {
        for (const part of p.parts) {
          part.thread.dispose();
          gl.deleteBuffer(part.buffer);
          gl.deleteVertexArray(part.vao);
        }
      }
      program.dispose();
    },
  };
}
