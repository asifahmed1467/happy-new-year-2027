// Stitched 3D polylines: the one "thread of light" look for every line that is not a firework star.
// Used by the skyline, the tower, boats and lettering. Only the director edits this file.
import { mat4 } from 'gl-matrix';
import type { Frame } from '../core/contracts';
import type { Rgb } from '../core/colors';
import { createProgram, type Program } from './program';

export type Vec3 = [number, number, number];

export interface StitchLine {
  pts: Vec3[];
  /** brightness multiplier */
  weight?: number;
  /** film seconds: the line is sewn on from start to end. Omit = already there */
  sew?: [number, number];
  /** film seconds: the line is unpicked from its far end. Omit = never */
  unpick?: [number, number];
}

export interface StitchStyle {
  color: Rgb; // linear
  hot: Rgb; // linear, used at the needle point
  intensity: number;
  /** line width in pixels at 2160p */
  width: number;
  /** stitch period in world units (64% thread, 36% gap) */
  stitch: number;
  /** object -> world; identity when omitted */
  model?: mat4;
  /** discard fragments below the waterline (default true) */
  clipWater?: boolean;
}

export interface StitchSet {
  /** total arc length of all lines */
  readonly length: number;
  draw(frame: Frame, style: StitchStyle): void;
  dispose(): void;
}

const VERT = `#version 300 es
precision highp float;
layout(location=0) in vec3 aA;
layout(location=1) in vec3 aB;
layout(location=2) in vec2 aS;      // arc length at A and B
layout(location=3) in vec4 aLine;   // line length, sew start, sew end, weight
layout(location=4) in vec2 aUn;     // unpick start, end
uniform mat4 uViewProj, uModel;
uniform vec2 uResolution;
uniform float uPxScale, uWidth, uT;
out float vS; out float vSide; out float vVisible; out float vNeedle; out float vAlpha; out float vWeight; out float vWorldY;
void main(){
  int id = gl_VertexID;                       // 0,1 = A side -1,+1 ; 2,3 = B side -1,+1
  float end = float(id >> 1);
  float side = (id & 1) == 1 ? 1.0 : -1.0;
  float sewn = aLine.z > aLine.y ? clamp((uT - aLine.y) / (aLine.z - aLine.y), 0.0, 1.0) : 1.0;
  float un = aUn.y > aUn.x ? clamp((uT - aUn.x) / (aUn.y - aUn.x), 0.0, 1.0) : 0.0;
  float visible = aLine.x * sewn * (1.0 - un);
  float moving = (sewn > 0.0 && sewn < 1.0) || (un > 0.0 && un < 1.0) ? 1.0 : 0.0;
  vec3 wa = (uModel * vec4(aA, 1.0)).xyz;
  vec3 wb = (uModel * vec4(aB, 1.0)).xyz;
  float s = mix(aS.x, aS.y, end);
  // loose thread falls a little while being unpicked
  float loose = un > 0.0 && un < 1.0 ? exp(-max(visible - s, 0.0) * 0.6) * 0.9 : 0.0;
  vec3 w = mix(wa, wb, end) - vec3(0.0, loose, 0.0);
  vWorldY = w.y;
  vec4 a = uViewProj * vec4(wa, 1.0);
  vec4 b = uViewProj * vec4(wb, 1.0);
  vec4 p = uViewProj * vec4(w, 1.0);
  vec2 d = (b.xy / b.w - a.xy / a.w) * uResolution;
  vec2 n = length(d) > 1e-4 ? normalize(vec2(-d.y, d.x)) : vec2(0.0, 1.0);
  float px = uWidth * uPxScale;
  float wide = max(px, 1.25);                 // never thinner than 1.25 px: fade instead
  p.xy += n * side * wide / uResolution * 2.0 * p.w;
  gl_Position = visible > min(aS.x, aS.y) ? p : vec4(2.0, 2.0, 2.0, 1.0);
  vS = s; vSide = side; vVisible = visible; vNeedle = moving; vAlpha = px / wide; vWeight = aLine.w;
}`;

const FRAG = `#version 300 es
precision highp float;
in float vS; in float vSide; in float vVisible; in float vNeedle; in float vAlpha; in float vWeight; in float vWorldY;
uniform vec3 uColor, uHot;
uniform float uIntensity, uStitch, uClipY;
out vec4 outColor;
void main(){
  if (vS > vVisible || vWorldY < uClipY) discard;
  float th = vS / uStitch;
  float c = fract(th);
  float aa = fwidth(th) + 0.04;
  float dash = smoothstep(0.0, aa, c) * (1.0 - smoothstep(0.64, 0.64 + aa, c));
  dash = mix(dash, 0.64, smoothstep(0.5, 1.0, fwidth(th)));
  float edge = 1.0 - smoothstep(0.35, 1.0, abs(vSide));
  float needle = vNeedle * exp(-max(vVisible - vS, 0.0) / (uStitch * 0.7));
  vec3 col = mix(uColor, uHot, needle);
  float lum = (dash * 1.5 + needle * 5.0) * edge * vAlpha * vWeight;
  outColor = vec4(col * lum * uIntensity, 1.0);
}`;

const programs = new WeakMap<WebGL2RenderingContext, Program>();
const IDENTITY = mat4.create();
const FLOATS = 14;

export function createStitchSet(gl: WebGL2RenderingContext, lines: readonly StitchLine[]): StitchSet {
  let prog = programs.get(gl);
  if (!prog || !gl.isProgram(prog.handle)) {
    prog = createProgram(gl, VERT, FRAG, 'stitch');
    programs.set(gl, prog);
  }
  const program = prog;
  const data: number[] = [];
  let count = 0;
  let total = 0;
  for (const line of lines) {
    let len = 0;
    for (let i = 1; i < line.pts.length; i++) len += dist(line.pts[i - 1], line.pts[i]);
    if (len === 0) continue;
    let s = 0;
    for (let i = 1; i < line.pts.length; i++) {
      const a = line.pts[i - 1], b = line.pts[i];
      const l = dist(a, b);
      data.push(
        a[0], a[1], a[2], b[0], b[1], b[2], s, s + l,
        len, line.sew?.[0] ?? 0, line.sew?.[1] ?? 0, line.weight ?? 1,
        line.unpick?.[0] ?? 0, line.unpick?.[1] ?? 0,
      );
      s += l;
      count++;
    }
    total += len;
  }
  const vao = gl.createVertexArray();
  const buf = gl.createBuffer();
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
  [3, 3, 2, 4, 2].reduce((offset, size, loc) => {
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, size, gl.FLOAT, false, FLOATS * 4, offset * 4);
    gl.vertexAttribDivisor(loc, 1);
    return offset + size;
  }, 0);
  gl.bindVertexArray(null);

  return {
    length: total,
    draw(frame, style) {
      if (count === 0 || style.intensity <= 0) return;
      program.use();
      gl.uniformMatrix4fv(program.u('uViewProj'), false, frame.camera.viewProj);
      gl.uniformMatrix4fv(program.u('uModel'), false, style.model ?? IDENTITY);
      gl.uniform2f(program.u('uResolution'), frame.viewport.width, frame.viewport.height);
      gl.uniform1f(program.u('uPxScale'), frame.viewport.pxScale);
      gl.uniform1f(program.u('uWidth'), style.width);
      gl.uniform1f(program.u('uT'), frame.t);
      gl.uniform3f(program.u('uColor'), style.color[0], style.color[1], style.color[2]);
      gl.uniform3f(program.u('uHot'), style.hot[0], style.hot[1], style.hot[2]);
      gl.uniform1f(program.u('uIntensity'), style.intensity);
      gl.uniform1f(program.u('uStitch'), style.stitch);
      gl.uniform1f(program.u('uClipY'), style.clipWater === false ? -1e6 : frame.waterline);
      gl.bindVertexArray(vao);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
      gl.bindVertexArray(null);
    },
    dispose() {
      gl.deleteBuffer(buf);
      gl.deleteVertexArray(vao);
    },
  };
}

function dist(a: Vec3, b: Vec3): number {
  return Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
}
