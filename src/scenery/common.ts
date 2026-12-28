// Shared helpers for the scenery layers: glow sprites, the screen-space waterline, stitched styles.
import type { mat4 } from 'gl-matrix';
import type { Frame } from '../core/contracts';
import { linear, THREADS, type Rgb } from '../core/colors';
import { smoothstep } from '../core/ease';
import { createProgram, type Program } from '../gl/program';
import type { StitchStyle } from '../gl/stitch';

export const MARIGOLD = THREADS.marigold;
export const RICE = THREADS.rice;
export const VERMILION = THREADS.vermilion;
export const WOOD: Rgb = linear('#D08A3A');

/** A preallocated stitch style whose colour takes the light of the fireworks. */
export interface LitStyle extends StitchStyle { color: [number, number, number] }

export function litStyle(width: number, stitch: number, hot: Rgb = MARIGOLD.hot): LitStyle {
  return { color: [0, 0, 0], hot, intensity: 0, width, stitch };
}

const clamped = new Float32Array(3);

/** the firework light, scaled so that no channel passes 0.8: the scenery never competes. Reused array. */
export function fireworkLight(frame: Frame): Float32Array {
  const w = frame.worldLight.color;
  const k = Math.min(1, 0.8 / Math.max(w[0], w[1], w[2], 1e-6));
  clamped[0] = w[0] * k;
  clamped[1] = w[1] * k;
  clamped[2] = w[2] * k;
  return clamped;
}

/** thread colour + a share of the firework light; returns the style for chaining */
export function light(style: LitStyle, base: Rgb, frame: Frame, intensity: number, share = 0.12): LitStyle {
  const w = fireworkLight(frame);
  style.color[0] = base[0] + w[0] * share;
  style.color[1] = base[1] + w[1] * share;
  style.color[2] = base[2] + w[2] * share;
  style.intensity = intensity * (1 + Math.min(0.15, 0.1 * (w[0] + w[1] + w[2])));
  return style;
}

/** the city steps back while the twelve lanterns carry the light (1 -> 0.6 -> 1) */
export const lanternHush = (t: number): number => 1 - 0.4 * smoothstep(13.9, 15.2, t) * (1 - smoothstep(19.6, 20.8, t));

/**
 * The waterline (world y = waterline, z = 0) in clip space: ndcY = out[0] + out[1] * ndcX.
 * The line lies in the mirror plane, so the mirrored matrix gives the same answer.
 */
export function waterNdc(viewProj: mat4, wl: number, out: Float32Array): void {
  const m = viewProj as Float32Array;
  const wa = m[7] * wl + m[15] - m[3] * 30;
  const wb = m[7] * wl + m[15] + m[3] * 30;
  const ax = (m[4] * wl + m[12] - m[0] * 30) / wa, ay = (m[5] * wl + m[13] - m[1] * 30) / wa;
  const bx = (m[4] * wl + m[12] + m[0] * 30) / wb, by = (m[5] * wl + m[13] + m[1] * 30) / wb;
  const slope = (by - ay) / (bx - ax);
  out[0] = ay - slope * ax;
  out[1] = slope;
}

// --------------------------------------------------------------------------------------------- sprites

const VERT = `#version 300 es
precision highp float;
layout(location=0) in vec3 aPos;
layout(location=1) in vec4 aInfo; // half width, half height (world), appear time, seed
uniform mat4 uViewProj;
uniform vec2 uResolution;
uniform vec3 uScale, uOffset;
uniform float uT, uClipY, uSize;
out vec2 vP; out float vAge; out float vSeed; out float vAlpha; out float vWorldY;
void main(){
  vec2 q = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1)) * 2.0 - 1.0;
  vec3 w = aPos * uScale + uOffset;
  vec4 p = uViewProj * vec4(w, 1.0);
  // world size -> pixels, never under 1.5 px (fade instead)
  vec2 half_ = aInfo.xy * uSize;
  float pxPerUnit = 0.5 * uResolution.y * 2.1445 / max(p.w, 1.0);
  vec2 px = half_ * pxPerUnit;
  vec2 wide = max(px, vec2(1.5));
  p.xy += q * wide / uResolution * 2.0 * p.w;
  gl_Position = uT >= aInfo.z ? p : vec4(2.0, 2.0, 2.0, 1.0);
  vP = q; vAge = uT - aInfo.z; vSeed = aInfo.w;
  vAlpha = px.x * px.y / (wide.x * wide.y);
  vWorldY = w.y + q.y * half_.y;
}`;

const FRAG = `#version 300 es
precision highp float;
in vec2 vP; in float vAge; in float vSeed; in float vAlpha; in float vWorldY;
uniform vec3 uColor;
uniform float uIntensity, uClipY, uT, uTwinkle;
uniform int uShape;
out vec4 outColor;
void main(){
  if (vWorldY < uClipY) discard;
  float a;
  if (uShape == 0) {            // soft glow
    float r2 = dot(vP, vP);
    a = max(exp(-r2 * 5.0) - 0.007, 0.0);
  } else if (uShape == 1) {     // a lit window: a small patch of satin stitch
    float box = (1.0 - smoothstep(0.7, 1.0, abs(vP.x))) * (1.0 - smoothstep(0.75, 1.0, abs(vP.y)));
    a = box * (0.72 + 0.28 * cos(vP.x * 9.42));
    a *= smoothstep(0.0, 0.5, vAge) + 1.2 * exp(-max(vAge - 0.15, 0.0) * 4.0) * smoothstep(0.0, 0.15, vAge);
    a *= (0.45 + 0.55 * fract(vSeed * 7.31)) * (0.9 + 0.1 * sin(uT * (0.4 + vSeed) + vSeed * 40.0));
  } else {                      // glint: each sparkles briefly, at its own moment
    float cycle = fract(uT * (0.35 + 0.5 * fract(vSeed * 3.7)) + vSeed * 17.0);
    float on = uTwinkle > 0.5 ? smoothstep(0.0, 0.08, cycle) * (1.0 - smoothstep(0.08, 0.32, cycle)) : 0.2;
    float r2 = dot(vP, vP);
    float cross_ = exp(-abs(vP.x) * 14.0 - abs(vP.y) * 2.5) + exp(-abs(vP.y) * 14.0 - abs(vP.x) * 2.5);
    a = on * (max(exp(-r2 * 9.0) - 0.001, 0.0) + 0.5 * cross_ * max(1.0 - r2, 0.0));
  }
  outColor = vec4(uColor * a * uIntensity * vAlpha, 1.0);
}`;

export const GLOW = 0, WINDOW = 1, GLINT = 2;

const programs = new WeakMap<WebGL2RenderingContext, Program>();

export interface SpriteStyle {
  shape: number;
  color: Rgb;
  intensity: number;
  /** size multiplier */
  size?: number;
  scaleX?: number;
  scaleY?: number;
  scaleZ?: number;
  x?: number;
  y?: number;
  z?: number;
  clipWater?: boolean;
}

export interface Sprites {
  draw(frame: Frame, style: SpriteStyle): void;
  dispose(): void;
}

/** rows of [x, y, z, halfWidth, halfHeight, appearTime, seed] */
export function createSprites(gl: WebGL2RenderingContext, rows: readonly number[][]): Sprites {
  let prog = programs.get(gl);
  if (!prog || !gl.isProgram(prog.handle)) {
    prog = createProgram(gl, VERT, FRAG, 'scenery sprite');
    programs.set(gl, prog);
  }
  const program = prog;
  const vao = gl.createVertexArray();
  const buf = gl.createBuffer();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(rows.flat()), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 28, 0);
  gl.vertexAttribDivisor(0, 1);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 28, 12);
  gl.vertexAttribDivisor(1, 1);
  gl.bindVertexArray(null);
  return {
    draw(frame, s) {
      if (s.intensity <= 0) return;
      program.use();
      gl.uniformMatrix4fv(program.u('uViewProj'), false, frame.camera.viewProj);
      gl.uniform2f(program.u('uResolution'), frame.viewport.width, frame.viewport.height);
      gl.uniform3f(program.u('uScale'), s.scaleX ?? 1, s.scaleY ?? 1, s.scaleZ ?? 1);
      gl.uniform3f(program.u('uOffset'), s.x ?? 0, s.y ?? 0, s.z ?? 0);
      gl.uniform1f(program.u('uT'), frame.t);
      gl.uniform1f(program.u('uClipY'), s.clipWater === false ? -1e6 : frame.waterline);
      gl.uniform1f(program.u('uSize'), s.size ?? 1);
      gl.uniform3f(program.u('uColor'), s.color[0], s.color[1], s.color[2]);
      gl.uniform1f(program.u('uIntensity'), s.intensity);
      gl.uniform1f(program.u('uTwinkle'), frame.reducedMotion ? 0 : 1);
      gl.uniform1i(program.u('uShape'), s.shape);
      gl.bindVertexArray(vao);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, rows.length);
      gl.bindVertexArray(null);
    },
    dispose() {
      gl.deleteBuffer(buf);
      gl.deleteVertexArray(vao);
    },
  };
}
