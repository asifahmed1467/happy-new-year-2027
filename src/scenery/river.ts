// The river: replaces everything below the waterline with rippled, stitched reflections.
import type { Layer } from '../core/contracts';
import { NIGHT } from './palette';
import { createProgram, FULLSCREEN_VERT, type Program } from '../gl/program';
import { FOV } from '../film/layout';
import { roadLevel } from '../film/timeline';
import { fireworkLight, waterNdc } from './common';

const FRAG = `#version 300 es
precision highp float;
uniform sampler2D uTex;
uniform vec2 uLine, uResolution;
uniform vec3 uWater, uLight;
uniform float uT, uDist, uTan, uEyeX, uRipple, uTower, uFade, uPx;
out vec4 outColor;
float hash(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float noise(vec2 p){
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.0), f.x), f.y);
}
void main(){
  vec2 uv = gl_FragCoord.xy / uResolution;
  vec2 ndc = uv * 2.0 - 1.0;
  float lineY = uLine.x + uLine.y * ndc.x;
  float below = (lineY - ndc.y) * 0.5 * uResolution.y; // pixels under the waterline
  float cover = clamp(below + 0.5, 0.0, 1.0);
  if (cover <= 0.0) discard;
  // position on the water plane (level camera)
  float horizonDrop = min(lineY, -0.03);
  float q = clamp(horizonDrop / min(ndc.y, -0.03), 0.02, 1.0); // 1 at the far bank, smaller near the viewer
  float depth = uDist * q;
  float wx = ndc.x * uTan * (uResolution.x / uResolution.y) * depth + uEyeX;
  float wz = uDist - depth;
  float far = q;
  // two scrolling noise layers
  float n1 = noise(vec2(wx * 0.11 + uT * 0.10, wz * 0.55 - uT * 0.75));
  float n2 = noise(vec2(wx * 0.31 - uT * 0.21, wz * 1.35 + uT * 0.52));
  vec2 wave = vec2(n1 - 0.5, n2 - 0.5);
  float under = max(lineY - ndc.y, 0.0) * 0.5; // uv distance under the bank
  float amp = uRipple * smoothstep(0.0, 0.05, under);
  vec2 off = vec2(wave.x * 0.008 + wave.y * 0.004, (n2 - 0.5) * 0.022 + (n1 - 0.5) * 0.012) * amp;
  // vertical stretch: longer towards the far bank
  float spread = (0.004 + 0.030 * far * far) * (0.35 + 0.65 * uRipple) * smoothstep(0.0, 0.08, under);
  vec3 refl = vec3(0.0);
  float total = 0.0;
  for (int i = -4; i <= 4; i++) {
    float k = float(i) / 4.0;
    float wgt = exp(-k * k * 1.8);
    vec2 s = uv + off + vec2(0.0, k * spread);
    float limit = (lineY * 0.5 + 0.5) - 0.002;
    s.y = min(s.y, limit);
    refl += texture(uTex, s).rgb * wgt;
    total += wgt;
  }
  refl /= total;
  float fromBank = clamp(under / max(horizonDrop * 0.5 + 0.5, 0.05), 0.0, 1.0); // 0 bank, 1 frame bottom
  float strength = mix(0.55, 0.15, fromBank) * (1.0 + 0.7 * uTower);
  // running stitches across the water: rows in depth, dashes along x
  float row = depth * 0.0 + (ndc.y - lineY) * uResolution.y * 0.5 / max(9.0 * uPx, 4.0) + wave.y * 1.6 * uRipple;
  float rowId = floor(row);
  float dashX = fract(gl_FragCoord.x / max(46.0 * uPx, 16.0) + hash(vec2(rowId, 3.0)) + wave.x * 0.7 * uRipple);
  float dash = smoothstep(0.0, 0.08, dashX) * (1.0 - smoothstep(0.64, 0.72, dashX));
  float thread = smoothstep(0.0, 0.3, fract(row)) * (1.0 - smoothstep(0.62, 0.92, fract(row)));
  float stitch = mix(0.42, 1.9, dash * thread);
  float bright = dot(refl, vec3(0.3, 0.6, 0.1));
  float broken = smoothstep(0.004, 0.08, bright);
  refl *= mix(1.0, stitch, broken);
  vec3 col = uWater + refl * strength;
  // faint threads of skylight on the moving surface
  float glint = smoothstep(0.70, 0.95, n2) * dash * thread * uRipple * (0.3 + 0.7 * far);
  col += glint * (vec3(0.004, 0.006, 0.013) + uLight * 0.05);
  // the far bank
  col += exp(-below / max(2.5 * uPx, 1.2)) * (vec3(0.004, 0.005, 0.012) + uLight * 0.03);
  outColor = vec4(col, cover * uFade);
}`;

export function createRiver(): Layer {
  let gl: WebGL2RenderingContext;
  let program: Program;
  const line = new Float32Array(2);
  const water = new Float32Array(3);
  for (let i = 0; i < 3; i++) water[i] = -Math.log(1 - NIGHT.water[i]) / 1.15;
  return {
    reflects: false,
    init(context) {
      gl = context;
      program = createProgram(gl, FULLSCREEN_VERT, FRAG, 'river');
    },
    draw(frame) {
      if (!frame.reflection) return;
      const t = frame.t;
      // after the film the water is gone with the rest of the scenery
      const fade = t > 52 ? Math.max(0, Math.min(1, frame.levels.scenery)) : 1 - roadLevel(t);
      if (fade <= 0) return;
      waterNdc(frame.camera.viewProj, frame.waterline, line);
      // still water until the needle touches it
      const touched = Math.max(0, Math.min(1, (t - 3) / 4));
      const w = fireworkLight(frame);
      program.use();
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, frame.reflection);
      gl.uniform1i(program.u('uTex'), 0);
      gl.uniform2f(program.u('uLine'), line[0], line[1]);
      gl.uniform2f(program.u('uResolution'), frame.viewport.width, frame.viewport.height);
      gl.uniform3f(program.u('uWater'), water[0], water[1], water[2]);
      gl.uniform3f(program.u('uLight'), w[0], w[1], w[2]);
      gl.uniform1f(program.u('uT'), frame.reducedMotion ? t * 0.25 : t);
      gl.uniform1f(program.u('uDist'), frame.camera.distance);
      gl.uniform1f(program.u('uTan'), Math.tan(FOV / 2));
      gl.uniform1f(program.u('uEyeX'), frame.camera.eye[0]);
      gl.uniform1f(program.u('uRipple'), 0.1 + 0.9 * touched);
      gl.uniform1f(program.u('uTower'), frame.levels.tower);
      gl.uniform1f(program.u('uFade'), fade);
      gl.uniform1f(program.u('uPx'), frame.viewport.pxScale);
      gl.bindVertexArray(null);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.blendFunc(gl.ONE, gl.ONE);
    },
    dispose: () => program.dispose(),
  };
}
