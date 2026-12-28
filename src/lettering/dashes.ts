// The countdown numerals: three braided threads of rounded, slanted stitches, sewn and unpicked one by one.
import type { Frame } from '../core/contracts';
import type { Thread } from '../core/colors';
import { sampleStrokes, type Point } from '../core/glyphs';
import { mulberry32 } from '../core/rng';
import { createProgram, type Program } from '../gl/program';
import { offset, type Block } from './text';

const VERT = `#version 300 es
precision highp float;
layout(location=0) in vec4 aStitch; // centre, direction
layout(location=1) in vec4 aLife;   // half length, width (px at 2160p), sewn at, unpicked at
uniform mat4 uViewProj;
uniform vec2 uResolution, uOrigin;
uniform float uPxScale, uScale, uT;
out vec2 vP; out float vLen; out float vFlash; out float vFade;
void main(){
  float age = uT - aLife.z;
  float leaving = 1.0 - clamp((aLife.w - uT) / 0.12, 0.0, 1.0);     // loosening before it is pulled out
  vec2 half_ = aStitch.zw * aLife.x * clamp(age / 0.05, 0.25, 1.0);
  vec2 c = aStitch.xy - vec2(0.0, 9.0 * leaving * leaving);
  vec4 a = uViewProj * vec4(uOrigin + (c - half_) * uScale, 0.0, 1.0);
  vec4 b = uViewProj * vec4(uOrigin + (c + half_) * uScale, 0.0, 1.0);
  vec2 pa = a.xy / a.w * uResolution * 0.5;
  vec2 pb = b.xy / b.w * uResolution * 0.5;
  float len = length(pb - pa);
  vec2 dir = (pb - pa) / max(len, 1e-3);
  float px = aLife.y * uPxScale;
  float r = max(px, 1.3) * 0.5;
  float end = float(gl_VertexID >> 1);
  float side = (gl_VertexID & 1) == 1 ? 1.0 : -1.0;
  float pad = r + 1.5;
  vec2 pos = mix(pa, pb, end) + dir * (end * 2.0 - 1.0) * pad + vec2(-dir.y, dir.x) * side * pad;
  bool live = age >= 0.0 && uT < aLife.w;
  gl_Position = live ? vec4(pos / (uResolution * 0.5) * a.w, 0.0, a.w) : vec4(2.0, 2.0, 2.0, 1.0);
  vP = vec2(mix(-pad, len + pad, end), side * pad) / r;
  vLen = len / r;
  vFlash = exp(-max(age, 0.0) * 16.0);
  vFade = 1.0 - 0.7 * leaving;
}`;

const FRAG = `#version 300 es
precision highp float;
in vec2 vP; in float vLen; in float vFlash; in float vFade;
uniform vec3 uColor, uHot;
uniform float uIntensity;
out vec4 outColor;
void main(){
  float d = length(vec2(vP.x - clamp(vP.x, 0.0, vLen), vP.y));
  float aa = max(fwidth(d), 0.05);
  float body = 1.0 - smoothstep(1.0 - aa, 1.0 + aa, d);
  float round_ = 0.6 + 0.55 * sqrt(max(1.0 - d * d, 0.0));
  float twist = 1.0 + 0.2 * sin(vP.x * 2.4 + vP.y * 2.2);
  vec3 col = mix(uColor, uHot, clamp(vFlash * 1.2, 0.0, 1.0));
  outColor = vec4(col * body * round_ * twist * vFade * (1.0 + 2.5 * vFlash) * uIntensity, 1.0);
}`;

/** glyph units */
const PERIOD = 10.6;
const GAUGE = 6.8;
const SLANT = 0.24;
const FLOATS = 8;

export interface Dashes {
  draw(frame: Frame, numeral: number, thread: Thread, x: number, y: number, scale: number, intensity: number): void;
  dispose(): void;
}

/** `timing[i]` = when numeral i starts to be sewn, how long it takes, and when unpicking starts (or never) */
export function createDashes(
  gl: WebGL2RenderingContext, blocks: Block[], timing: { at: number; sew: number; unpick: number }[],
): Dashes {
  const program: Program = createProgram(gl, VERT, FRAG, 'dashes');
  const rnd = mulberry32(108);
  const sets = blocks.map((block, n) => {
    const { at, sew, unpick } = timing[n];
    const lengths = block.strokes.map((s) => s.reduce(
      (sum, p, i) => (i ? sum + Math.hypot(p[0] - s[i - 1][0], p[1] - s[i - 1][1]) : 0), 0,
    ));
    const total = lengths.reduce((a, b) => a + b, 0);
    const data: number[] = [];
    let before = 0;
    block.strokes.forEach((stroke, k) => {
      [0, GAUGE, -GAUGE].forEach((off, strand) => {
        const pts = off === 0 ? stroke : offset(stroke, off);
        let len = 0;
        for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
        const count = Math.max(2, Math.round(len / PERIOD));
        const s = sampleStrokes([pts], count * 8);
        for (let i = 0; i < count; i++) {
          // the outer threads are stitched half a step behind the middle one, which braids them
          const shift = strand === 0 ? 4 : 7;
          const j = Math.min(count * 8 - 2, i * 8 + shift);
          const a = s[Math.max(0, j - 3)], m: Point = s[j], b = s[Math.min(count * 8 - 1, j + 3)];
          const angle = Math.atan2(b[1] - a[1], b[0] - a[0]) + SLANT + (rnd() - 0.5) * 0.14;
          const where = (before + (lengths[k] * (i + 0.5)) / count) / total;
          data.push(
            m[0], m[1], Math.cos(angle), Math.sin(angle),
            len / count * (0.27 + 0.05 * rnd()), strand === 0 ? 17 : 13.5,
            at + where * sew, unpick < 1e8 ? unpick + (1 - where) * sew * 0.7 : 1e9,
          );
        }
      });
      before += lengths[k];
    });
    const vao = gl.createVertexArray();
    const buf = gl.createBuffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
    for (let loc = 0; loc < 2; loc++) {
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 4, gl.FLOAT, false, FLOATS * 4, loc * 16);
      gl.vertexAttribDivisor(loc, 1);
    }
    gl.bindVertexArray(null);
    return { vao, buf, count: data.length / FLOATS };
  });

  return {
    draw(frame, numeral, thread, x, y, scale, intensity) {
      if (intensity <= 0) return;
      const set = sets[numeral];
      program.use();
      gl.uniformMatrix4fv(program.u('uViewProj'), false, frame.camera.viewProj);
      gl.uniform2f(program.u('uResolution'), frame.viewport.width, frame.viewport.height);
      gl.uniform2f(program.u('uOrigin'), x, y);
      gl.uniform1f(program.u('uPxScale'), frame.viewport.pxScale);
      gl.uniform1f(program.u('uScale'), scale);
      gl.uniform1f(program.u('uT'), frame.t);
      gl.uniform3f(program.u('uColor'), thread.main[0], thread.main[1], thread.main[2]);
      gl.uniform3f(program.u('uHot'), thread.hot[0], thread.hot[1], thread.hot[2]);
      gl.uniform1f(program.u('uIntensity'), intensity);
      gl.bindVertexArray(set.vao);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, set.count);
      gl.bindVertexArray(null);
    },
    dispose() {
      for (const s of sets) {
        gl.deleteBuffer(s.buf);
        gl.deleteVertexArray(s.vao);
      }
      program.dispose();
    },
  };
}
