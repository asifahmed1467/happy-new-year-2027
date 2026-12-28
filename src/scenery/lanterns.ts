// Twelve fanush, one for each month: they rise from the boats and go out, each at its own height.
import type { Layer } from '../core/contracts';
import { mulberry32 } from '../core/rng';
import { BOATS } from '../film/layout';
import { createProgram, type Program } from '../gl/program';
import { fireworkLight } from './common';
import { LAMP, PAPER } from './palette';

const VERT = `#version 300 es
precision highp float;
layout(location=0) in vec4 aLife;  // boat, start, out, seed
layout(location=1) in vec4 aPath;  // start offset x, z, drift x, size
layout(location=2) in vec2 aDepth; // climb height, brightness
uniform mat4 uViewProj;
uniform vec3 uBoat[3];
uniform float uT, uRise, uSway, uSpread;
out vec2 vP; out float vLit; out float vEmber; out float vSeed; out float vWorldY; out float vBright;
void main(){
  vec2 q = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1)) * 2.0 - 1.0;
  float age = uT - aLife.y;
  float a = max(age, 0.0);
  float up = (aDepth.x * (1.0 - exp(-a * 0.8)) + 2.6 * a) * uRise;
  vec3 w = uBoat[int(aLife.x)] + vec3(aPath.x * uSpread, 0.0, aPath.y);
  w.x += aPath.z * uSpread * a + uSway * sin(a * 1.4 + aLife.w * 20.0) * 0.6;
  w.y += up;
  vec4 p = uViewProj * vec4(w, 1.0);
  vec2 half_ = vec2(2.4, 3.2) * aPath.w;
  vBright = aDepth.y;
  vec4 c = uViewProj * vec4(w + vec3(half_.x, 0.0, 0.0), 1.0);
  vec4 d = uViewProj * vec4(w + vec3(0.0, half_.y, 0.0), 1.0);
  p.xy += q.x * (c.xy - p.xy * c.w / p.w) + q.y * (d.xy - p.xy * d.w / p.w);
  float left = aLife.z - uT;
  vLit = smoothstep(0.0, 0.6, age) * smoothstep(-0.1, 0.55, left);
  vEmber = smoothstep(0.5, 0.0, left) * smoothstep(-0.9, -0.1, left);
  gl_Position = age > 0.0 && (vLit > 0.0 || vEmber > 0.0) ? p : vec4(2.0, 2.0, 2.0, 1.0);
  vP = q; vSeed = aLife.w; vWorldY = w.y + q.y * half_.y;
}`;

const FRAG = `#version 300 es
precision highp float;
in vec2 vP; in float vLit; in float vEmber; in float vSeed; in float vWorldY; in float vBright;
uniform vec3 uPaper, uFlame, uLight;
uniform float uT, uClipY, uLevel;
out vec4 outColor;
void main(){
  if (vWorldY < uClipY) discard;
  vec2 p = vP * 1.8;                       // the body spans about -1..1
  float y = p.y;
  // narrow mouth, broad rounded crown
  float w = mix(0.48, 0.88, smoothstep(-1.0, 0.45, y)) * (y > 0.45 ? sqrt(max(1.0 - pow((y - 0.45) / 0.62, 2.0), 0.0)) : 1.0);
  float aa = fwidth(p.x) + 0.01;
  float inside = smoothstep(-aa, aa, w - abs(p.x)) * step(-1.0, y) * step(y, 1.07);
  float u = p.x / max(w, 0.05);
  float warm = 0.16 + 0.55 * exp(-length(vec2(p.x * 1.2, y + 0.75)) * 1.5);
  // thread: ribs, rim and outline as running stitches
  float dash = smoothstep(0.0, 0.12, fract(y * 3.2 + vSeed)) * (1.0 - smoothstep(0.64, 0.76, fract(y * 3.2 + vSeed)));
  float ribAt = min(min(abs(abs(u) - 0.74), abs(abs(u) - 0.4)), abs(u)) * w;
  float rib = 1.0 - smoothstep(0.035, 0.035 + aa, ribAt);
  float side = exp(-pow((abs(p.x) - w) / 0.06, 2.0)) * step(-1.0, y) * step(y, 1.07);
  float rim = exp(-pow((y + 1.0) / 0.06, 2.0)) * step(abs(p.x), 0.5);
  float hoop = exp(-pow((y - 0.45) / 0.035, 2.0)) * inside;
  float threads = (rib * inside * 1.1 + side * 0.9 + hoop * 0.5) * dash + rim;
  float flicker = 0.92 + 0.08 * sin(uT * 9.0 + vSeed * 30.0) * sin(uT * 4.3 + vSeed * 11.0);
  float flame = exp(-dot(vec2(p.x * 5.0, (y + 0.82) * 3.6), vec2(p.x * 5.0, (y + 0.82) * 3.6)));
  float halo = max(exp(-dot(vP, vP) * 3.6) - 0.028, 0.0);
  vec3 col = uPaper * (inside * warm * 0.48 + halo * 0.2) * flicker + uFlame * (threads * 0.6 * flicker + flame * 2.0);
  col += uLight * (threads + inside * 0.1) * 0.12;
  col *= vLit;
  float spark = exp(-dot(vec2(p.x, y + 0.8), vec2(p.x, y + 0.8)) * 30.0);
  col += uPaper * spark * vEmber * 0.9;
  outColor = vec4(col * uLevel * vBright, 1.0);
}`;

/** start, out: all gone by 19.8, each at a different height */
const LIVES: [number, number][] = [
  [14.0, 18.5], [14.25, 17.3], [14.4, 19.7], [14.15, 19.1], [14.7, 17.9], [14.55, 18.8],
  [14.95, 19.4], [15.1, 17.7], [14.85, 18.2], [15.4, 19.55], [15.25, 18.95], [15.55, 19.25],
];
/** per lantern (same order): boat, offset x, z, drift x, size, climb height, brightness. Three are near. */
const PATHS: [number, number, number, number, number, number, number][] = [
  [0, -8, 14, -0.7, 2.5, 20, 1.0],
  [1, -16, -6, -0.5, 1.2, 8, 0.7],
  [2, 9, -4, 0.6, 1.3, 46, 0.7],
  [0, 4, -8, 0.3, 1.5, 48, 0.75],
  [1, 10, 2, 0.8, 1.7, 14, 0.85],
  [2, -9, 16, -0.2, 2.6, 30, 1.0],
  [0, -18, -10, -0.4, 1.1, 34, 0.65],
  [1, -7, 14, -0.5, 2.2, 40, 1.0],
  [2, 13, -8, 0.4, 1.2, 18, 0.65],
  [0, 17, -2, 0.7, 1.6, 6, 0.8],
  [1, 18, -12, 0.3, 1.1, 54, 0.65],
  [2, -2, -6, 0.2, 1.4, 56, 0.75],
];
const FLOATS = 10;

export function createLanterns(): Layer {
  let gl: WebGL2RenderingContext;
  let program: Program;
  let vao: WebGLVertexArrayObject;
  let buf: WebGLBuffer;
  const boats = new Float32Array(9);
  return {
    reflects: true,
    init(context) {
      gl = context;
      program = createProgram(gl, VERT, FRAG, 'lanterns');
      const rnd = mulberry32(12);
      const data = new Float32Array(12 * FLOATS);
      // far ones first, so that the near lanterns are drawn last
      LIVES.forEach(([start, out], i) => {
        const [boat, x, z, drift, size, climb, bright] = PATHS[i];
        data.set([boat, start, out, rnd(), x, z, drift, size, climb, bright], i * FLOATS);
      });
      vao = gl.createVertexArray();
      buf = gl.createBuffer();
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      for (let loc = 0; loc < 3; loc++) {
        gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(loc, loc < 2 ? 4 : 2, gl.FLOAT, false, FLOATS * 4, loc * 16);
        gl.vertexAttribDivisor(loc, 1);
      }
      gl.bindVertexArray(null);
    },
    draw(frame) {
      const t = frame.t;
      if (t < 14 || t > 20.6 || frame.levels.scenery <= 0) return;
      const portrait = frame.viewport.portrait;
      const places = portrait ? BOATS.portrait : BOATS.landscape;
      for (let i = 0; i < 3; i++) {
        boats[i * 3] = places[i].x;
        boats[i * 3 + 1] = frame.waterline + 4;
        boats[i * 3 + 2] = places[i].z;
      }
      const w = fireworkLight(frame);
      program.use();
      gl.uniformMatrix4fv(program.u('uViewProj'), false, frame.camera.viewProj);
      gl.uniform3fv(program.u('uBoat[0]'), boats);
      gl.uniform1f(program.u('uT'), t);
      gl.uniform1f(program.u('uRise'), portrait ? 1.9 : 0.85);
      gl.uniform1f(program.u('uSpread'), portrait ? 0.7 : 1);
      gl.uniform1f(program.u('uSway'), frame.reducedMotion ? 0 : 1);
      gl.uniform3f(program.u('uPaper'), PAPER[0], PAPER[1], PAPER[2]);
      gl.uniform3f(program.u('uFlame'), LAMP[0], LAMP[1], LAMP[2]);
      gl.uniform3f(program.u('uLight'), w[0], w[1], w[2]);
      gl.uniform1f(program.u('uClipY'), frame.waterline);
      gl.uniform1f(program.u('uLevel'), frame.levels.scenery);
      gl.bindVertexArray(vao);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, 12);
      gl.bindVertexArray(null);
    },
    dispose() {
      program.dispose();
      gl.deleteBuffer(buf);
      gl.deleteVertexArray(vao);
    },
  };
}
