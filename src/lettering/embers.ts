// The stars of the last three willows, cooling into embers and gathering into a stitched 2027.
// Everything is computed in the vertex shader from t; nothing is updated per frame.
import type { Frame } from '../core/contracts';
import { THREADS } from '../core/colors';
import { sampleStrokes, type Point } from '../core/glyphs';
import { mulberry32 } from '../core/rng';
import { SHELLS } from '../film/cues';
import { shellStars } from '../fireworks';
import { PRESETS } from '../fireworks/presets';
import { createProgram, type Program } from '../gl/program';
import { block, offset } from './text';

const VERT = `#version 300 es
#define SEGMENTS 8
precision highp float;
layout(location=0) in vec4 aVel;    // launch velocity, shell index
layout(location=1) in vec4 aTarget; // glyph point, stroke tangent (loose dust: x = 1 for a leading thread)
layout(location=2) in vec4 aSeed;   // left-to-right 0..1, two randoms, thread weight (0 = loose dust)
uniform mat4 uViewProj;
uniform vec2 uResolution, uOrigin;
uniform float uPxScale, uScale, uT, uDrag, uGravity, uLead;
uniform vec3 uCentre[5];
uniform float uBirth[5];
out vec2 vP; out float vLen; out float vSet; out float vLum; out float vHot; out float vWarm;

vec3 starPos(float age){
  float e = (1.0 - exp(-uDrag * age)) / uDrag;
  vec3 p = uCentre[int(aVel.w)] + aVel.xyz * e;
  p.y -= (uGravity / uDrag) * (age - e);
  return p;
}
float leader, t0, t1;
vec3 place(float t){
  // after 53 the embers stop falling: age eases to a halt with continuous speed
  float born = uBirth[int(aVel.w)];
  float age = max(min(t, 53.0) - born, 0.0) + (t > 53.0 ? 0.45 * (1.0 - exp(-(t - 53.0) / 0.45)) : 0.0) + uLead;
  vec3 from = starPos(age);
  float u = clamp((t - t0) / (t1 - t0), 0.0, 1.0);
  float e = mix(u, u * u * (3.0 - 2.0 * u), 0.6);          // a steady pace keeps the stream even
  vec3 to = vec3(uOrigin + aTarget.xy * uScale, 0.0);
  // eight shared streams, one above and one below each digit: every ember of a stream is drawn
  // through the same two control points, so they fall into one curve and peel off at the end
  float digit = clamp(floor((aTarget.x + 237.5) / 125.0), 0.0, 3.0);
  float over = aTarget.y > 0.0 ? 1.0 : -1.0;
  float cx = -187.5 + 125.0 * digit;
  float swing = mod(digit, 2.0) * 2.0 - 1.0;
  float wide = (1.0 - leader) * (aSeed.y - 0.5);
  vec2 c1 = vec2(cx - 150.0 + 45.0 * swing, over * (165.0 + 30.0 * swing)) + vec2(34.0, 22.0 * over) * wide;
  // the last control point follows the glyph, so a digit shows its shape before it has fully arrived
  vec2 c2 = aTarget.xy + vec2(-62.0 + 14.0 * swing, over * 16.0 + 12.0 * swing) + vec2(10.0, 8.0) * wide;
  vec3 a = vec3(uOrigin + c1 * uScale, 0.0);
  vec3 b = vec3(uOrigin + c2 * uScale, 0.0);
  float f = 1.0 - e;
  return f * f * f * from + 3.0 * f * f * e * a + 3.0 * f * e * e * b + e * e * e * to;
}
vec2 screen(vec3 p, out float w){
  vec4 c = uViewProj * vec4(p, 1.0);
  w = c.w;
  return c.xy / c.w * uResolution * 0.5;
}
void main(){
  float thread = aSeed.w;
  leader = thread == 0.0 && aTarget.z > 0.5 ? 1.0 : 0.0;
  // embers set off one after another, so that each stream is strung out along its curve
  float turn = fract(aSeed.y * 7.31);
  t0 = 52.75 + aSeed.x * 0.3 + turn * 0.75 - leader * 0.1;
  t1 = 54.0 + aSeed.x * 0.85 + turn * 0.3 + aSeed.z * 0.05 - leader * 0.15;
  float settle = smoothstep(t1 - 0.22, t1, uT);
  float along = float(gl_VertexID >> 1) / float(SEGMENTS);
  float side = (gl_VertexID & 1) == 1 ? 1.0 : -1.0;
  float w, unused;

  // the tail is the ember's own path, a little way back in time: it curves with the flow
  // loose drift is only sparks; the length comes with the pull of the stream
  float pulled = smoothstep(t0, t0 + 0.4, uT);
  float longest = mix(14.0, mix(55.0 + 70.0 * aSeed.z, 340.0, leader), pulled) * uPxScale;
  vec2 headNow = screen(place(uT), w);
  float speed = length(headNow - screen(place(uT - 0.03), unused)) / 0.03;
  float back = min(mix(0.24, 0.55, leader), longest / max(speed, 1.0));
  // short while it turns from falling to gathering, so that no tail folds back on itself
  back = min(back, 0.08 + 0.9 * max(uT - t0 - 0.1, t0 - uT));
  float len = min(speed * back, longest);
  vec2 pos = screen(place(uT - back * along), unused);
  vec2 ahead = screen(place(uT - back * max(along - 0.12, 0.0)), unused);
  vec2 behind = screen(place(uT - back * min(along + 0.12, 1.0)), unused);
  vec2 dir = ahead - behind;
  dir = length(dir) > 1e-3 ? normalize(dir) : vec2(1.0, 0.0);

  if (thread > 0.0 && settle > 0.0) {                 // becomes one stitch of the numeral
    float a = atan(aTarget.w, aTarget.z) + (aSeed.y - 0.5) * 0.16;
    vec2 half_ = vec2(cos(a), sin(a)) * (3.4 + 0.9 * aSeed.z) * uScale;
    vec3 g = vec3(uOrigin + aTarget.xy * uScale, 0.0);
    vec2 s0 = screen(vec3(g.xy + half_, 0.0), unused);
    vec2 s1 = screen(vec3(g.xy - half_, 0.0), unused);
    pos = mix(pos, mix(s0, s1, along), settle);
    dir = normalize(mix(dir, normalize(s0 - s1), settle));
    len = mix(len, length(s0 - s1), settle);
  }

  float px = mix(leader > 0.5 ? 7.0 : 6.0, thread > 0.0 ? 15.0 * thread : 3.0, settle) * uPxScale;
  float wide = max(px, 1.3);
  float cap = along < 0.001 ? 1.0 : along > 0.999 ? -1.0 : 0.0;
  pos += dir * cap * wide + vec2(-dir.y, dir.x) * side * wide;
  gl_Position = vec4(pos / (uResolution * 0.5) * w, 0.0, w);
  float half_w = wide * 0.5;
  vP = vec2(along * len - cap * wide, side * wide) / half_w;
  vLen = len / half_w;
  vSet = settle * thread;

  float appear = smoothstep(52.0, 53.0, uT);
  float twinkle = 0.8 + 0.2 * sin(uT * (7.0 + 9.0 * aSeed.y) + aSeed.z * 40.0);
  float flash = uT > t1 ? exp(-(uT - t1) * 5.0) : 0.0;
  // stragglers: once the gathering starts, only part of the loose dust stays lit
  float thinned = 1.0 - smoothstep(53.0, 53.7, uT) * step(0.66, aSeed.z) * (1.0 - leader);
  float dust = mix(0.62, 0.95, leader) * twinkle * thinned * (1.0 - smoothstep(t1 - 0.45, t1 + 0.1, uT));
  float stitch = mix(0.62 * twinkle, 0.62 + 1.1 * flash, settle);
  vLum = appear * (thread > 0.0 ? stitch * mix(1.0, thread, settle * 0.6) : dust) * (px / wide);
  vHot = flash * 0.55 * step(0.001, thread) + 0.3 * leader;
  vWarm = max(settle * step(0.001, thread), max(leader, 0.35 + 0.45 * aSeed.z));
}`;

const FRAG = `#version 300 es
precision highp float;
in vec2 vP; in float vLen; in float vSet; in float vLum; in float vHot; in float vWarm;
uniform vec3 uMain, uEmber, uHot;
out vec4 outColor;
void main(){
  float d = length(vec2(vP.x - clamp(vP.x, 0.0, vLen), vP.y));
  float body = 1.0 - smoothstep(0.45, 1.25, d);
  // a flying ember is bright at its head and thins away; a settled stitch is even, like thread
  float s = clamp(vP.x / max(vLen, 1e-3), 0.0, 1.0);
  float settled = clamp(vSet * 2.0, 0.0, 1.0);
  float fall = mix(pow(max(1.0 - 0.92 * s, 0.0), 1.3), 1.0, settled);
  float twist = 1.0 + 0.22 * vSet * sin(vP.x * 2.6 + vP.y * 2.2);
  vec3 col = mix(mix(uEmber, uMain, vWarm), uHot, vHot * (1.0 - s));
  outColor = vec4(col * body * fall * twist * vLum * 1.6, 1.0);
}`;

const SEGMENTS = 8;
/** loose embers beyond the stitches; the rest of the curtain's stars are left to fade with their shells */
const DUST = 1700;
const LEADERS = 130;
const FLOATS = 12;
/** glyph units between stitches along each strand, and the strands (offset, thread weight) */
const PERIOD = 10.6;
const STRANDS: [number, number][] = [[0, 1], [6.4, 0.62], [-6.4, 0.62]];
/** stars' reference age when they are matched to places in the numeral */
const MATCH = 2.3;

interface Target { x: number; y: number; tx: number; ty: number; w: number }

export interface Embers {
  /** `origin` = world position of the centre of 2027, `scale` = world units per glyph unit */
  draw(frame: Frame, originX: number, originY: number, scale: number): void;
  readonly width: number;
  dispose(): void;
}

export function createEmbers(gl: WebGL2RenderingContext): Embers {
  const text = block('2027');
  const rnd = mulberry32(2027);

  const stitches: Target[] = [];
  for (const stroke of text.strokes) {
    for (const [off, w] of STRANDS) {
      const pts = off === 0 ? stroke : offset(stroke, off);
      let len = 0;
      for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
      const n = Math.max(2, Math.round(len / PERIOD));
      const s = sampleStrokes([pts], n * 4);
      for (let i = 0; i < n; i++) {
        const a = s[i * 4], m: Point = s[i * 4 + 2], b = s[i * 4 + 3];
        const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        stitches.push({ x: m[0], y: m[1], tx: (b[0] - a[0]) / l, ty: (b[1] - a[1]) / l, w });
      }
    }
  }

  // the stars of the five curtain shells at the end of the finale
  const shells = SHELLS.filter((c) => c.preset === 'curtain').map((c) => ({
    land: shellStars(c, false), port: shellStars(c, true),
  }));
  const centres = [new Float32Array(15), new Float32Array(15)];
  shells.forEach((s, i) => { centres[0].set(s.land.center, i * 3); centres[1].set(s.port.center, i * 3); });
  const births = new Float32Array(5);
  shells.forEach((s, i) => { births[i] = s.land.birth; });
  const drag = shells[0].land.drag;
  const gravity = shells[0].land.gravity;
  const e = (1 - Math.exp(-drag * MATCH)) / drag;

  const stars: { v: Float32Array; o: number; shell: number; x: number }[] = [];
  shells.forEach((s, shell) => {
    for (let i = 0; i < s.land.count; i++) {
      stars.push({ v: s.land.velocities, o: i * 4, shell, x: s.land.center[0] + s.land.velocities[i * 4] * e + (rnd() - 0.5) * 30 });
    }
  });
  // left stars go to the left of the numeral, so the streams never cross the whole sky
  stars.sort((a, b) => a.x - b.x);

  // keep an even share of the stars: every stitch needs one, the dust is capped
  const keep = Math.min(stars.length, stitches.length + DUST);
  const chosen = Array.from({ length: keep }, (_, i) => stars[Math.floor((i * stars.length) / keep)]);
  const dustCount = Math.max(0, keep - stitches.length);
  const dustPoints = sampleStrokes(text.strokes, dustCount).map(([x, y]): Target =>
    ({ x: x + (rnd() - 0.5) * 4, y: y + (rnd() - 0.5) * 4, tx: rnd() < LEADERS / Math.max(1, dustCount) ? 1 : 0, ty: 0, w: 0 }));

  // give every stitch a star, spread evenly over the sorted stars
  const byX = (a: Target, b: Target): number => a.x - b.x;
  stitches.sort(byX);
  dustPoints.sort(byX);
  const rows: { star: (typeof stars)[number]; target: Target; order: number }[] = [];
  let si = 0, di = 0;
  chosen.forEach((star, i) => {
    const want = Math.floor(((i + 1) * stitches.length) / chosen.length);
    const target = want > si ? stitches[si++] : dustPoints[Math.min(di++, dustPoints.length - 1)];
    rows.push({ star, target, order: rnd() });
  });
  // stitches first (always drawn), then dust in random order (thinned by the quality tier)
  rows.sort((a, b) => (a.target.w > 0 ? 0 : 1) - (b.target.w > 0 ? 0 : 1) || a.order - b.order);

  const data = new Float32Array(rows.length * FLOATS);
  rows.forEach(({ star, target }, i) => {
    data.set([
      star.v[star.o], star.v[star.o + 1], star.v[star.o + 2], star.shell,
      target.x, target.y, target.tx, target.ty,
      target.x / text.width + 0.5, rnd(), rnd(), target.w,
    ], i * FLOATS);
  });

  const program: Program = createProgram(gl, VERT, FRAG, 'embers');
  const vao = gl.createVertexArray();
  const buf = gl.createBuffer();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
  for (let loc = 0; loc < 3; loc++) {
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 4, gl.FLOAT, false, FLOATS * 4, loc * 16);
    gl.vertexAttribDivisor(loc, 1);
  }
  gl.bindVertexArray(null);
  const th = THREADS.marigold;

  return {
    width: text.width,
    draw(frame, originX, originY, scale) {
      program.use();
      gl.uniformMatrix4fv(program.u('uViewProj'), false, frame.camera.viewProj);
      gl.uniform2f(program.u('uResolution'), frame.viewport.width, frame.viewport.height);
      gl.uniform2f(program.u('uOrigin'), originX, originY);
      gl.uniform1f(program.u('uPxScale'), frame.viewport.pxScale);
      gl.uniform1f(program.u('uScale'), scale);
      gl.uniform1f(program.u('uT'), frame.t);
      gl.uniform1f(program.u('uDrag'), drag);
      gl.uniform1f(program.u('uLead'), PRESETS.curtain.lead);
      gl.uniform1f(program.u('uGravity'), gravity);
      gl.uniform1fv(program.u('uBirth'), births);
      gl.uniform3fv(program.u('uCentre'), centres[frame.viewport.portrait ? 1 : 0]);
      gl.uniform3f(program.u('uMain'), th.main[0], th.main[1], th.main[2]);
      gl.uniform3f(program.u('uEmber'), th.ember[0], th.ember[1], th.ember[2]);
      gl.uniform3f(program.u('uHot'), th.hot[0], th.hot[1], th.hot[2]);
      gl.bindVertexArray(vao);
      const n = stitches.length + Math.floor(dustCount * frame.quality.stars);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, (SEGMENTS + 1) * 2, Math.min(n, rows.length));
      gl.bindVertexArray(null);
    },
    dispose() {
      gl.deleteBuffer(buf);
      gl.deleteVertexArray(vao);
      program.dispose();
    },
  };
}
