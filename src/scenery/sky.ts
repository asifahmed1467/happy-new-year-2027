// Night gradient, woven cloth hint, low cloud lit by the fireworks, cross-stitch stars.
import type { Layer } from '../core/contracts';
import { NIGHT, RICE_SKY } from './palette';
import { mulberry32 } from '../core/rng';
import { createProgram, FULLSCREEN_VERT, type Program } from '../gl/program';
import { fireworkLight, waterNdc } from './common';

const SKY = `#version 300 es
precision highp float;
in vec2 vUv;
uniform vec3 uTop, uLow, uLight;
uniform vec2 uLine, uResolution;
uniform float uT, uPx, uMirror, uCloud;
out vec4 outColor;
float hash(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float noise(vec2 p){
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.0), f.x), f.y);
}
void main(){
  vec2 ndc = vUv * 2.0 - 1.0;
  float line = uLine.x + uLine.y * ndc.x;
  // in the mirrored pass, show the sky that stands the same distance above the water
  float y = mix(ndc.y, 2.0 * line - ndc.y, uMirror);
  float v = y * 0.5 + 0.5;
  vec3 c = mix(uLow, uTop, smoothstep(0.1, 1.0, v));
  // weave: warp and weft, 3%
  float cell = max(5.0, 14.0 * uPx);
  vec2 g = gl_FragCoord.xy / cell;
  float over = mod(floor(g.x) + floor(g.y), 2.0);
  vec2 th = sin(fract(g) * 3.14159);
  float weave = mix(th.y, th.x, over) - 0.64;
  c *= 1.0 + weave * 0.09 * (1.0 - uMirror);
  vec3 hdr = -log(1.0 - c) / 1.15; // undo the tone map: the sky shows its exact colours
  // low cloud
  float h = y - line;
  float band = smoothstep(-0.02, 0.18, h) * (1.0 - smoothstep(0.18, 0.75, h));
  if (band > 0.0) {
    float aspect = uResolution.x / uResolution.y;
    vec2 p = vec2(ndc.x * aspect * 1.6 + uT * 0.012, h * 7.0);
    float n = noise(p) * 0.6 + noise(p * 2.3 + 7.1) * 0.3 + noise(p * 5.1 + 3.3) * 0.1;
    float cloud = band * smoothstep(0.42, 0.85, n);
    hdr += cloud * uCloud * (uLight * 0.015 + vec3(0.0016, 0.0022, 0.0046));
  }
  outColor = vec4(hdr, 1.0);
}`;

const STAR_VERT = `#version 300 es
precision highp float;
layout(location=0) in vec4 aStar; // x (ndc), y (ndc), level, seed
uniform vec2 uLine, uResolution;
uniform float uT, uPx, uMirror, uShift;
out vec2 vP; out float vLum;
void main(){
  vec2 q = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1)) * 2.0 - 1.0;
  float x = aStar.x;
  float y = mod(aStar.y - uShift + 1.0, 2.0) - 1.0; // the sky slides a little as the camera tilts
  float line = uLine.x + uLine.y * x;
  float fade = smoothstep(line + 0.14, line + 0.55, y) * smoothstep(0.0, 0.06, 1.0 - abs(y));
  y = mix(y, 2.0 * line - y, uMirror);
  float size = max(3.0, (7.0 + 4.0 * aStar.z) * uPx); // half size in px
  gl_Position = vec4(vec2(x, y) + q * size / uResolution * 2.0, 0.0, 1.0);
  float twinkle = 0.82 + 0.18 * sin(uT * (0.5 + aStar.w) + aStar.w * 50.0);
  vLum = (0.05 + 0.09 * aStar.z * aStar.z * 0.5) * twinkle * fade;
  float a = (aStar.w - 0.5) * 0.7;
  vP = mat2(cos(a), sin(a), -sin(a), cos(a)) * q * 1.2;
}`;

const STAR_FRAG = `#version 300 es
precision highp float;
in vec2 vP; in float vLum;
uniform vec3 uColor;
uniform float uLevel;
out vec4 outColor;
void main(){
  float d = min(abs(vP.x - vP.y), abs(vP.x + vP.y)) * 0.707;
  float aa = fwidth(vP.x) * 0.9;
  float thread = 1.0 - smoothstep(0.1, 0.1 + aa, d);
  float ends = 1.0 - smoothstep(0.65, 0.9, max(abs(vP.x), abs(vP.y)));
  outColor = vec4(uColor * thread * ends * vLum * uLevel * 2.2, 1.0);
}`;

const STARS = 290;

export function createSky(): Layer {
  let gl: WebGL2RenderingContext;
  let sky: Program;
  let star: Program;
  let vao: WebGLVertexArrayObject;
  let buf: WebGLBuffer;
  const line = new Float32Array(2);
  return {
    reflects: true,
    init(context) {
      gl = context;
      sky = createProgram(gl, FULLSCREEN_VERT, SKY, 'sky');
      star = createProgram(gl, STAR_VERT, STAR_FRAG, 'sky stars');
      const rnd = mulberry32(911);
      const data = new Float32Array(STARS * 4);
      // jittered grid, so that no clumps or holes appear
      const cols = 17;
      const rows = Math.ceil(STARS / cols);
      for (let i = 0; i < STARS; i++) {
        data[i * 4] = ((i % cols) + rnd()) / cols * 2 - 1;
        data[i * 4 + 1] = (Math.floor(i / cols) + rnd()) / rows * 2 - 1;
        const k = rnd();
        data[i * 4 + 2] = k < 0.62 ? 0 : k < 0.9 ? 1 : 2;
        data[i * 4 + 3] = rnd();
      }
      vao = gl.createVertexArray();
      buf = gl.createBuffer();
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0);
      gl.vertexAttribDivisor(0, 1);
      gl.bindVertexArray(null);
    },
    draw(frame) {
      const { width, height, pxScale } = frame.viewport;
      const mirror = frame.pass === 'reflection' ? 1 : 0;
      const w = fireworkLight(frame);
      waterNdc(frame.camera.viewProj, frame.waterline, line);
      sky.use();
      gl.uniform3f(sky.u('uTop'), NIGHT.top[0], NIGHT.top[1], NIGHT.top[2]);
      gl.uniform3f(sky.u('uLow'), NIGHT.low[0], NIGHT.low[1], NIGHT.low[2]);
      gl.uniform3f(sky.u('uLight'), w[0], w[1], w[2]);
      gl.uniform2f(sky.u('uLine'), line[0], line[1]);
      gl.uniform2f(sky.u('uResolution'), width, height);
      gl.uniform1f(sky.u('uT'), frame.reducedMotion ? 0 : frame.t);
      gl.uniform1f(sky.u('uPx'), pxScale);
      gl.uniform1f(sky.u('uMirror'), mirror);
      gl.uniform1f(sky.u('uCloud'), frame.levels.scenery);
      gl.bindVertexArray(null);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      if (frame.levels.scenery <= 0) return;
      star.use();
      gl.uniform2f(star.u('uLine'), line[0], line[1]);
      gl.uniform2f(star.u('uResolution'), width, height);
      gl.uniform1f(star.u('uT'), frame.reducedMotion ? 0 : frame.t);
      gl.uniform1f(star.u('uPx'), pxScale);
      gl.uniform1f(star.u('uMirror'), mirror);
      gl.uniform1f(star.u('uShift'), frame.camera.target[1] * 0.0022);
      gl.uniform1f(star.u('uLevel'), frame.levels.scenery * (mirror ? 0.4 : 1));
      gl.uniform3f(star.u('uColor'), RICE_SKY[0], RICE_SKY[1], RICE_SKY[2]);
      gl.bindVertexArray(vao);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, STARS);
      gl.bindVertexArray(null);
    },
    dispose() {
      sky.dispose();
      star.dispose();
      gl.deleteBuffer(buf);
      gl.deleteVertexArray(vao);
    },
  };
}
