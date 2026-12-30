// The finale's backdrop: the whole Purbachal expressway photograph its road traced in flowing thread, with traffic of light.
// Bangladesh keeps left: headlights come towards us on the right, tail lights go away on the left.
import type { Layer } from '../core/contracts';
import { smoothstep } from '../core/ease';
import { roadLevel } from '../film/timeline';
import { createProgram, FULLSCREEN_VERT, type Program } from '../gl/program';

/** the lines of the road as marked on the photograph, in units of a 682 x 461 copy of it */
const ROAD: readonly (readonly number[])[] = [
  [23, 214, 70, 216, 120, 221, 165, 221, 186, 208, 205, 190, 222, 170, 236, 148, 250, 131, 271, 119],
  [33, 257, 62, 266, 95, 274, 125, 278, 114, 296, 95, 318, 72, 349, 52, 375, 30, 402],
  [340, 63, 318, 105, 295, 154, 270, 200, 245, 248, 220, 291, 195, 335, 170, 385, 150, 420, 136, 443],
  [356, 62, 359, 110, 368, 150, 384, 182, 406, 213, 430, 250, 452, 290, 470, 322, 490, 360, 512, 400, 540, 438],
  [380, 75, 402, 112, 432, 152, 466, 191, 505, 232, 545, 275, 580, 312, 620, 352, 650, 386, 678, 418],
  [450, 272, 476, 265, 506, 266, 545, 276],
  [287, 240, 306, 232, 336, 230, 370, 231, 395, 236, 408, 250, 403, 265, 385, 276, 351, 282, 316, 279, 295, 268, 285, 253, 287, 240],
  [240, 446, 243, 415, 252, 385, 266, 361, 286, 340, 311, 328, 346, 326, 385, 328, 411, 342, 430, 362, 443, 390, 450, 420, 447, 448],
];
const UNITS = { x: 682, y: 461 };
const LENGTHS = new Float32Array(ROAD.map((line) => {
  let arc = 0;
  for (let i = 0; i + 3 < line.length; i += 2) arc += Math.hypot(line[i + 2] - line[i], line[i + 3] - line[i + 1]);
  return arc;
}));
/** texels of the field per unit of the drawing, and how far from a line it is measured */
const FINE = 1.5, REACH = 40;
let field: Float32Array | null = null;

/** for every texel: distance to the nearest line, the same with the side as its sign, arc length there, line number */
function measure(): Float32Array {
  if (field) return field;
  const width = Math.round(UNITS.x * FINE), height = Math.round(UNITS.y * FINE);
  const out = new Float32Array(width * height * 4);
  for (let i = 0; i < out.length; i += 4) out[i] = out[i + 1] = REACH;
  ROAD.forEach((line, id) => {
    let arc = 0;
    for (let i = 0; i + 3 < line.length; i += 2) {
      const ax = line[i], ay = line[i + 1], bx = line[i + 2] - ax, by = line[i + 3] - ay;
      const long2 = bx * bx + by * by;
      const x0 = Math.max(0, Math.floor((Math.min(ax, ax + bx) - REACH) * FINE));
      const x1 = Math.min(width - 1, Math.ceil((Math.max(ax, ax + bx) + REACH) * FINE));
      const y0 = Math.max(0, Math.floor((Math.min(ay, ay + by) - REACH) * FINE));
      const y1 = Math.min(height - 1, Math.ceil((Math.max(ay, ay + by) + REACH) * FINE));
      for (let y = y0; y <= y1; y++) {
        for (let x = x0; x <= x1; x++) {
          const px = (x + 0.5) / FINE - ax, py = (y + 0.5) / FINE - ay;
          const h = Math.min(1, Math.max(0, (px * bx + py * by) / long2));
          const d = Math.hypot(px - bx * h, py - by * h);
          const at = (y * width + x) * 4;
          if (d >= out[at]) continue;
          out[at] = d;
          out[at + 1] = bx * py - by * px < 0 ? -d : d;
          out[at + 2] = arc + Math.sqrt(long2) * h;
          out[at + 3] = id;
        }
      }
      arc += Math.sqrt(long2);
    }
  });
  field = out;
  return out;
}

const FRAG = `#version 300 es
precision highp float;
uniform sampler2D uTex;
uniform vec2 uResolution;
uniform float uT, uZoom, uReveal, uAlpha, uAspect, uDrive;
out vec4 outColor;
uniform sampler2D uLines;
uniform float uLen[${ROAD.length}];
const vec2 LINES = vec2(682.0, 461.0);
/** where the road meets the sky, in picture coordinates (y down) */
const vec2 VP = vec2(0.505, 0.155);
const vec3 GOLD = vec3(1.0, 0.76, 0.28), RED = vec3(0.92, 0.2, 0.12), GREEN = vec3(0.16, 0.78, 0.42), WHITE = vec3(1.0, 0.95, 0.82);
float hash(vec2 p){ vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
/** gold, green, red, pink, teal and round again, without a jump */
vec3 palette(float k){
  float f = fract(k) * 5.0;
  vec3 c[5] = vec3[5](GOLD, GREEN, RED, vec3(0.93, 0.26, 0.55), vec3(0.14, 0.78, 0.74));
  int i = int(f);
  return mix(c[i], c[(i + 1) % 5], smoothstep(0.3, 0.7, fract(f)));
}
float luma(vec3 c){ return dot(c, vec3(0.2126, 0.7152, 0.0722)); }

/** light of the vehicles on one lane, which meets the bottom edge of the picture at x = lane */
float traffic(vec2 p, float lane, float way, float seed){
  float d = (p.y - VP.y) / (1.0 - VP.y);
  if (d < 0.03) return 0.0;
  float x = VP.x + (lane - VP.x) * d;
  float across = abs(p.x - x) * uAspect / (0.0016 + 0.0042 * d);
  float along = 1.6 / d + way * uDrive * (0.55 + 0.25 * hash(vec2(seed, 1.0))) + seed * 7.13;
  float car = fract(along);
  float there = step(0.45, hash(vec2(floor(along), seed)));
  float shape = way > 0.0 ? smoothstep(0.0, 0.04, car) * exp(-car * 7.0) : smoothstep(0.0, 0.04, 1.0 - car) * exp(-(1.0 - car) * 7.0);
  return there * shape * exp(-across * across) * smoothstep(0.03, 0.12, d);
}

void main(){
  vec2 px = vec2(gl_FragCoord.x, uResolution.y - gl_FragCoord.y);
  float unit = min(uResolution.x, uResolution.y);
  // the whole photograph, uncropped
  float wide = uResolution.x > uResolution.y ? min(uResolution.y * 0.97 * uAspect, uResolution.x) : uResolution.x;
  vec2 half_ = vec2(wide, wide / uAspect) * 0.5;
  vec2 centre = uResolution * vec2(0.5, uResolution.x > uResolution.y ? 0.5 : 0.4);
  vec2 q = px - centre;
  vec2 away = abs(q) - half_;
  float out_ = max(away.x, away.y);      // < 0 inside the photograph

  vec3 col = vec3(0.0);
  float cover = 0.0;
  if (out_ < 0.0) {
    vec2 p = q / (half_ * 2.0) + 0.5;
    p = VP + (p - VP) / uZoom;
    vec2 t = 1.0 / vec2(textureSize(uTex, 0));
    vec3 c = texture(uTex, p).rgb;
    vec3 near = 0.25 * (texture(uTex, p + vec2(t.x, 0.0)).rgb + texture(uTex, p - vec2(t.x, 0.0)).rgb
      + texture(uTex, p + vec2(0.0, t.y)).rgb + texture(uTex, p - vec2(0.0, t.y)).rgb);
    c = max(c + (c - near) * 1.1, 0.0);  // sharpen: the source is small
    // the lamps of the city glow and shimmer
    vec3 halo = vec3(0.0);
    for (int i = 0; i < 8; i++) {
      float a = float(i) * 0.7854;
      halo += max(texture(uTex, p + vec2(cos(a), sin(a)) * t * 3.5).rgb - 0.22, 0.0);
    }
    float twinkle = 0.7 + 0.3 * sin(uT * 5.0 + hash(floor(p / t / 2.0)) * 40.0);
    c = c * 0.82 + halo * 0.09 + smoothstep(0.3, 0.8, luma(c)) * c * 0.55 * twinkle;
    // a fine cross weave: cloth, without losing the detail
    float cell = max(unit / 190.0, 3.0);
    vec2 f = fract(px / cell) - 0.5;
    float cross_ = 1.0 - smoothstep(0.1, 0.24, min(abs(f.x - f.y), abs(f.x + f.y)) * 0.707);
    c *= 0.9 + 0.2 * cross_;
    float head = traffic(p, 0.535, 1.0, 1.0) + traffic(p, 0.57, 1.0, 2.0) + traffic(p, 0.605, 1.0, 3.0)
      + traffic(p, 0.73, 1.0, 4.0) + traffic(p, 0.775, 1.0, 5.0);
    float tail = traffic(p, 0.475, -1.0, 6.0) + traffic(p, 0.44, -1.0, 7.0) + traffic(p, 0.405, -1.0, 8.0)
      + traffic(p, 0.28, -1.0, 9.0) + traffic(p, 0.235, -1.0, 10.0);
    c += vec3(1.0, 0.86, 0.55) * head + vec3(1.0, 0.09, 0.02) * tail;
    // revealed from the horizon outwards, behind a glowing needle
    float far = length((p - VP) * vec2(uAspect, 1.0)) + 0.06 * hash(floor(px / cell));
    float shown = smoothstep(0.0, 0.04, uReveal - far);
    col = c * shown + GOLD * shown * exp(-max(uReveal - far, 0.0) * 30.0) * cross_ * 0.6;
    // the edges melt into the night
    cover = smoothstep(0.0, unit * 0.04, -out_);
    col *= cover;
  }

  // thread sewn along the lines of the road, in the stitch of the map's border
  vec2 at = (VP + (q / (half_ * 2.0) + 0.5 - VP) / uZoom) * LINES;
  float k = half_.x * 2.0 * uZoom / LINES.x;            // screen pixels per unit of the drawing
  vec4 near_ = texture(uLines, at / LINES);
  float best = near_.x, side = sign(near_.y), along = near_.z;
  float id = floor(near_.w + 0.5);
  float len = uLen[int(id)];
  float wide_ = unit * 0.0052;
  float d1 = best * k;
  float u = along * k;                                  // arc length in screen pixels
  float sewn = smoothstep(0.0, 0.03, uReveal / 1.3 - along / len - 0.02);
  vec3 thick = palette(along / 260.0 - uT * 0.55 + id * 0.17);
  vec3 fine = palette(along / 260.0 - uT * 0.55 + id * 0.17 + 0.4);
  float s = fract((u - uT * unit * 0.05) / (wide_ * 3.0));
  float dash = smoothstep(0.0, 0.14, s) * (1.0 - smoothstep(0.7, 0.84, s));
  float rope = 1.0 - smoothstep(wide_ * 0.75, wide_ * 1.15, d1);
  // a needle runs along every line, again and again
  float head = fract(along / len - uT * 0.55 + id * 0.31);
  float needle = exp(-(1.0 - head) * 16.0) + exp(-head * 200.0);
  float wave = sin(u / wide_ * 0.55) * 0.5 + sin(u / wide_ * 1.3 + 1.7) * 0.3;
  float thread = 1.0 - smoothstep(wide_ * 0.18, wide_ * 0.45, abs(side * d1 - wide_ * (2.5 + 0.8 * wave)));
  vec3 sewing = thick * (rope * (0.5 + 0.5 * dash) * (1.0 + 0.8 * needle) + exp(-d1 * d1 / (wide_ * wide_ * 7.0)) * (0.22 + 0.3 * needle))
    + fine * thread * 0.75 + vec3(1.0, 0.95, 0.85) * needle * rope * 0.6;
  col = col * (1.0 - 0.6 * rope * sewn) + sewing * sewn * cover;

  // undo the film's tone map, so that the picture keeps its own colours
  vec3 linear = -log(1.0 - min(col, vec3(0.93))) / 1.15;
  outColor = vec4(linear * uAlpha, cover * uAlpha);
}`;

const picture = typeof Image === 'undefined' ? null : new Image();

/** waits for the photograph, so that the first frame and the export have it */
export async function loadBackdrop(): Promise<void> {
  if (!picture) return;
  picture.src = '/road.jpg';
  try { await picture.decode(); } catch { /* without it the finale plays over a dark sky */ }
}

export function createBackdrop(): Layer {
  let gl: WebGL2RenderingContext;
  let program: Program;
  let texture: WebGLTexture;
  let lines: WebGLTexture;
  return {
    reflects: false,
    init(context) {
      gl = context;
      program = createProgram(gl, FULLSCREEN_VERT, FRAG, 'backdrop');
      texture = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, texture);
      if (picture?.naturalWidth) gl.texImage2D(gl.TEXTURE_2D, 0, gl.SRGB8_ALPHA8, gl.RGBA, gl.UNSIGNED_BYTE, picture);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      lines = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, lines);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, Math.round(UNITS.x * FINE), Math.round(UNITS.y * FINE), 0, gl.RGBA, gl.FLOAT, measure());
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    },
    draw(frame) {
      const t = frame.t;
      const alpha = roadLevel(t);
      if (alpha <= 0 || !picture?.naturalWidth) return;
      const still = frame.reducedMotion;
      program.use();
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.uniform1i(program.u('uTex'), 0);
      gl.uniform2f(program.u('uResolution'), frame.viewport.width, frame.viewport.height);
      gl.uniform1f(program.u('uT'), t);
      gl.uniform1f(program.u('uAspect'), picture.naturalWidth / picture.naturalHeight);
      gl.uniform1f(program.u('uZoom'), still ? 1 : 1 + 0.008 * Math.max(0, t - 47));
      gl.uniform1f(program.u('uDrive'), still ? 0 : t - 47);
      gl.uniform1f(program.u('uReveal'), still ? 1.6 : 1.6 * smoothstep(47.0, 48.6, t));
      gl.uniform1f(program.u('uAlpha'), alpha);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, lines);
      gl.uniform1i(program.u('uLines'), 1);
      gl.uniform1fv(program.u('uLen[0]'), LENGTHS);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindVertexArray(null);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.blendFunc(gl.ONE, gl.ONE);
    },
    dispose() {
      gl.deleteTexture(texture);
      gl.deleteTexture(lines);
      program.dispose();
    },
  };
}
