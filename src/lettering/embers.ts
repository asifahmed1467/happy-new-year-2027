// The stars of the last three willows, cooling into embers and gathering into a stitched 2027.
// Everything is computed in the vertex shader from t; nothing is updated per frame.
import type { Frame } from '../core/contracts';
import { THREADS } from '../core/colors';
import { sampleStrokes, type Point } from '../core/glyphs';
import { mulberry32 } from '../core/rng';
import { SHELLS } from '../film/cues';
import { shellStars } from '../fireworks';
import { createProgram, type Program } from '../gl/program';
import { block, offset } from './text';

const VERT = `#version 300 es
precision highp float;
layout(location=0) in vec4 aVel;    // launch velocity, shell index
layout(location=1) in vec4 aTarget; // glyph point, stroke tangent
layout(location=2) in vec4 aSeed;   // left-to-right 0..1, two randoms, thread weight (0 = loose dust)
uniform mat4 uViewProj;
uniform vec2 uResolution, uOrigin;
uniform float uPxScale, uScale, uT, uDrag, uGravity;
uniform vec3 uCentre[3];
out vec2 vP; out float vLen; out float vHalf; out float vLum; out float vHot; out float vWarm;

vec3 starPos(float age){
  float e = (1.0 - exp(-uDrag * age)) / uDrag;
  vec3 p = uCentre[int(aVel.w)] + aVel.xyz * e;
  p.y -= (uGravity / uDrag) * (age - e);
  return p;
}
float arrive(){ return 54.05 + aSeed.x * 1.02 + aSeed.z * 0.12; }
vec3 place(float t){
  // after 53 the embers stop falling: age eases to a halt with continuous speed
  float age = t <= 53.0 ? max(t - 51.0, 0.0) : 2.0 + 0.45 * (1.0 - exp(-(t - 53.0) / 0.45));
  vec3 from = starPos(age);
  float t0 = 53.0 + aSeed.x * 0.5 + aSeed.y * 0.22;
  float u = clamp((t - t0) / (arrive() - t0), 0.0, 1.0);
  float e = u * u * u * (u * (u * 6.0 - 15.0) + 10.0);
  vec3 to = vec3(uOrigin + aTarget.xy * uScale, 0.0);
  vec3 p = mix(from, to, e);
  vec2 d = to.xy - from.xy;
  vec2 n = vec2(-d.y, d.x) / max(length(d), 1e-3);
  float bend = sin(e * 3.14159265);
  // a shared swirl (streams) plus a little of each ember's own; both vanish on arrival
  p.xy += n * bend * (7.0 * sin(from.y * 0.09 + from.x * 0.05) + (aSeed.y - 0.5) * 5.0);
  p.xy += vec2(sin(e * 7.0 + aSeed.z * 6.28), cos(e * 6.0 + aSeed.y * 6.28)) * bend * 1.4;
  return p;
}
void main(){
  int id = gl_VertexID;
  float thread = aSeed.w;
  float t1 = arrive();
  float settle = smoothstep(t1 - 0.22, t1, uT);
  vec3 head = place(uT);
  vec3 tail = place(uT - 0.16 - 0.1 * aSeed.z);
  vec3 g = vec3(uOrigin + aTarget.xy * uScale, 0.0);
  if (thread > 0.0) {                                  // becomes one stitch of the numeral
    float a = atan(aTarget.w, aTarget.z) + (aSeed.y - 0.5) * 0.16;
    vec3 half_ = vec3(cos(a), sin(a), 0.0) * (3.4 + 0.9 * aSeed.z) * uScale;
    head = mix(head, g + half_, settle);
    tail = mix(tail, g - half_, settle);
  }
  vec4 ca = uViewProj * vec4(head, 1.0);
  vec4 cb = uViewProj * vec4(tail, 1.0);
  vec2 pa = ca.xy / ca.w * uResolution * 0.5;
  vec2 pb = cb.xy / cb.w * uResolution * 0.5;
  vec2 d = pb - pa;
  float len = length(d);
  vec2 dir = len > 1e-3 ? d / len : vec2(1.0, 0.0);
  // an ember keeps a short tail, however fast it is pulled
  float longest = (34.0 + 56.0 * aSeed.z) * uPxScale;
  if (settle * thread == 0.0 && len > longest) { len = longest; pb = pa + dir * len; }
  float px = mix(6.0, thread > 0.0 ? 15.0 * thread : 3.0, settle) * uPxScale;
  float wide = max(px, 1.3);
  float end = float(id >> 1);
  float side = (id & 1) == 1 ? 1.0 : -1.0;
  vec2 pos = mix(pa, pb, end) + dir * (end * 2.0 - 1.0) * wide + vec2(-dir.y, dir.x) * side * wide;
  gl_Position = vec4(pos / (uResolution * 0.5) * ca.w, 0.0, ca.w);
  vP = vec2(mix(-wide, len + wide, end), side * wide) / (wide * 0.5);
  vLen = len / (wide * 0.5);
  vHalf = settle * thread;
  float appear = smoothstep(52.0, 53.0, uT);
  float twinkle = 0.75 + 0.25 * sin(uT * (7.0 + 9.0 * aSeed.y) + aSeed.z * 40.0);
  float flash = uT > t1 ? exp(-(uT - t1) * 5.0) : 0.0;
  float gather = smoothstep(53.0, 53.4, uT);
  // loose dust is absorbed by the thread as it arrives
  float dust = 0.62 * twinkle * (1.0 - smoothstep(t1 - 0.5, t1 + 0.15, uT));
  float stitch = mix(0.62 * twinkle, 0.62 + 1.1 * flash, settle);
  vLum = appear * (thread > 0.0 ? stitch * mix(1.0, thread, settle * 0.6) : dust) * (px / wide)
    * mix(1.0, 0.8, gather * (1.0 - settle));
  vHot = flash * 0.55 * step(0.001, thread);
  vWarm = max(settle * step(0.001, thread), 0.3 + 0.5 * aSeed.z);
}`;

const FRAG = `#version 300 es
precision highp float;
in vec2 vP; in float vLen; in float vHalf; in float vLum; in float vHot; in float vWarm;
uniform vec3 uMain, uEmber, uHot;
out vec4 outColor;
void main(){
  float d = length(vec2(vP.x - clamp(vP.x, 0.0, vLen), vP.y));
  float body = 1.0 - smoothstep(0.45, 1.25, d);
  // a loose ember is brightest at its head; a settled stitch is even, like thread
  float fall = mix(1.0 - 0.85 * clamp(vP.x / max(vLen, 1e-3), 0.0, 1.0), 1.0, clamp(vHalf * 2.0, 0.0, 1.0));
  float twist = 1.0 + 0.22 * vHalf * sin(vP.x * 2.6 + vP.y * 2.2);
  vec3 col = mix(mix(uEmber, uMain, vWarm), uHot, vHot);
  outColor = vec4(col * body * fall * twist * vLum * 1.5, 1.0);
}`;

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

  // the stars of the three hero shells at the end of the finale
  const shells = SHELLS.filter((c) => c.t === 51 && c.preset === 'willowHero').map((c) => ({
    land: shellStars(c, false), port: shellStars(c, true),
  }));
  const centres = [new Float32Array(9), new Float32Array(9)];
  shells.forEach((s, i) => { centres[0].set(s.land.center, i * 3); centres[1].set(s.port.center, i * 3); });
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

  const dustCount = Math.max(0, stars.length - stitches.length);
  const dustPoints = sampleStrokes(text.strokes, dustCount).map(([x, y]): Target =>
    ({ x: x + (rnd() - 0.5) * 12, y: y + (rnd() - 0.5) * 12, tx: 1, ty: 0, w: 0 }));

  // give every stitch a star, spread evenly over the sorted stars
  const byX = (a: Target, b: Target): number => a.x - b.x;
  stitches.sort(byX);
  dustPoints.sort(byX);
  const rows: { star: (typeof stars)[number]; target: Target; order: number }[] = [];
  let si = 0, di = 0;
  stars.forEach((star, i) => {
    const want = Math.floor(((i + 1) * stitches.length) / stars.length);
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
      gl.uniform1f(program.u('uGravity'), gravity);
      gl.uniform3fv(program.u('uCentre'), centres[frame.viewport.portrait ? 1 : 0]);
      gl.uniform3f(program.u('uMain'), th.main[0], th.main[1], th.main[2]);
      gl.uniform3f(program.u('uEmber'), th.ember[0], th.ember[1], th.ember[2]);
      gl.uniform3f(program.u('uHot'), th.hot[0], th.hot[1], th.hot[2]);
      gl.bindVertexArray(vao);
      const n = stitches.length + Math.floor(dustCount * frame.quality.stars);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, Math.min(n, rows.length));
      gl.bindVertexArray(null);
    },
    dispose() {
      gl.deleteBuffer(buf);
      gl.deleteVertexArray(vao);
      program.dispose();
    },
  };
}
