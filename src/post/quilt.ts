// The last scene: the camera pulls back and the night turns out to be a nakshi kantha.
// At t = 56 the output equals the source exactly; everything grows from there.
import type { Frame, QuiltPass } from '../core/contracts';
import { NIGHT } from '../core/colors';
import { easeInOut, clamp } from '../core/ease';
import { createProgram, FULLSCREEN_VERT, type Program } from '../gl/program';
import { buildBorder, STITCH_FLOATS } from './quiltBorder';

const SHRINK = 0.78;

/** shared: the cloth's soft folds, and the way back through the final tone map */
const COMMON = `
uniform float uT;
/** light on the folds, about -1..1; q is in cloth units (short side = 1000) */
float folds(vec2 q){
  float b = uT * 0.55;                                 // the cloth breathes
  float a = sin(dot(q, vec2(0.0062, 0.0021)) + 1.3 + 0.35 * sin(q.y * 0.004 + b * 0.6));
  float c = sin(dot(q, vec2(-0.0023, 0.0048)) + 4.0 + 0.22 * sin(b));
  float d = sin(dot(q, vec2(0.0105, -0.0072)) + 2.2 + 0.5 * sin(q.x * 0.003) + 0.18 * sin(b * 0.8));
  return a * 0.55 + c * 0.35 + d * 0.22;
}
/** linear HDR value that the final pass shows as the colour c */
vec3 untone(vec3 c){ return -log(1.0 - min(c, vec3(0.985))) / 1.15; }
`;

const CLOTH = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uTex;
uniform vec2 uResolution;
uniform float uScale, uZoom, uMix, uCloth;
uniform vec3 uColour, uFold;
out vec4 outColor;
${COMMON}
float hash(float n){ return fract(sin(n * 91.3458) * 47453.5453); }

vec3 filmAt(vec2 uv){ return max(texture(uTex, uv).rgb, 0.0); }

void main(){
  vec3 src = filmAt(vUv);
  float unit = min(uResolution.x, uResolution.y) / 1000.0;
  // position on the cloth (y down), which recedes together with the picture
  vec2 px = vec2(vUv.x, 1.0 - vUv.y) * uResolution;
  vec2 cp = (px - uResolution * 0.5) / uZoom + uResolution * 0.5;
  vec2 q = cp / unit;
  vec2 size = uResolution / unit;

  vec2 fuv = (vUv - 0.5) / uScale + 0.5;
  vec2 o = 0.3 * (1.0 / uScale - 1.0) / uResolution;   // gentle filtering while shrunk
  vec3 film = 0.25 * (filmAt(fuv + o) + filmAt(fuv - o) + filmAt(fuv + vec2(o.x, -o.y)) + filmAt(fuv + vec2(-o.x, o.y)));
  vec2 edge = min(fuv, 1.0 - fuv) * uResolution / min(uResolution.x, uResolution.y);
  float inside = smoothstep(0.0, 0.014 * uCloth + 1e-5, min(edge.x, edge.y));

  // plain weave with slubs: threads over and under
  vec2 cell = q / 4.4 + vec2(sin(q.y * 0.031) * 0.35, sin(q.x * 0.027) * 0.35);
  vec2 id = floor(cell), f = fract(cell);
  float over = mod(id.x + id.y, 2.0);
  float yarn = sin(3.14159 * mix(f.y, f.x, over));
  float slub = (hash(id.x) - 0.5) * 0.3 + (hash(id.y + 57.0) - 0.5) * 0.3;
  float fade = smoothstep(0.35, 0.8, fwidth(cell.x));
  float weave = mix(0.62 + 0.6 * yarn + slub, 1.0, fade);
  float mottle = 1.0 + 0.1 * sin(q.x * 0.021 + sin(q.y * 0.017) * 2.0) * sin(q.y * 0.026 + 2.0);

  float fold = folds(q);
  vec3 cloth = mix(uColour, uFold * 1.25, smoothstep(0.05, 0.95, fold));
  cloth *= (1.0 + 0.45 * min(fold, 0.0)) * weave * mottle;

  // kantha ground: rows of tiny running stitches that echo the picture's edge, rippled by hand
  vec2 margin = size * (1.0 - ${SHRINK}) * 0.5;
  vec2 d2 = abs(q - size * 0.5) - (size * 0.5 - margin);
  float out_ = max(d2.x, d2.y);
  float along = d2.x > d2.y ? q.y : q.x;
  float row = (out_ + 2.2 * sin(along * 0.045)) / 13.0;
  float line = 1.0 - smoothstep(0.08, 0.2, abs(fract(row) - 0.5));
  float dash = smoothstep(0.25, 0.4, abs(fract(along / 17.0 + hash(floor(row)) ) - 0.5) * 2.0);
  cloth += uFold * 1.5 * line * dash * step(6.0, out_) * (0.8 + 0.4 * yarn);

  vec3 shown = 1.0 - exp(-film * 1.15);
  float onThread = mix(1.0, (0.78 + 0.22 * weave) * (1.0 + 0.14 * fold), uCloth);
  vec3 picture = shown * onThread + cloth * 0.72 * (1.0 - shown) * uCloth;
  // puckering shadow just outside the embroidered field
  float shade = 1.0 - 0.3 * exp(-max(out_, 0.0) / 9.0) * step(0.0, out_);
  vec3 result = untone(mix(cloth * shade, picture, inside));
  outColor = vec4(mix(src, result, uMix), 1.0);
}`;

const STITCH_VERT = `#version 300 es
precision highp float;
layout(location=0) in vec4 aAnchor; // side, u, lane, kind
layout(location=1) in vec4 aEnds;   // in the side's frame: along, towards the picture
layout(location=2) in vec4 aColour; // linear rgb, width
layout(location=3) in vec2 aTime;   // visible from, to
uniform vec2 uResolution;
uniform float uZoom, uShadow;
uniform float uT;
out vec2 vP; out float vLen; out vec3 vColour; out vec2 vQ; out float vKind; out float vAge;
void main(){
  float unit = min(uResolution.x, uResolution.y) / 1000.0;
  vec2 size = uResolution / unit;
  vec2 margin = size * (1.0 - ${SHRINK}) * 0.5;
  int side = int(aAnchor.x);
  int lane = int(aAnchor.z);
  vec2 along = side == 0 ? vec2(1, 0) : side == 1 ? vec2(0, 1) : side == 2 ? vec2(-1, 0) : vec2(0, -1);
  vec2 inward = vec2(-along.y, along.x);
  vec2 inset = lane == 0 ? margin * 0.5 : lane == 1 ? margin - 6.0 : max(margin * 0.5 - 52.0, vec2(5.0));
  vec2 lo = inset, hi = size - inset;
  vec2 c0 = side == 0 ? lo : side == 1 ? vec2(hi.x, lo.y) : side == 2 ? hi : vec2(lo.x, hi.y);
  vec2 c1 = side == 0 ? vec2(hi.x, lo.y) : side == 1 ? hi : side == 2 ? vec2(lo.x, hi.y) : lo;
  vec2 anchor = mix(c0, c1, aAnchor.y);
  vec2 a = anchor + along * aEnds.x + inward * aEnds.y;
  vec2 b = anchor + along * aEnds.z + inward * aEnds.w;
  if (lane == 3) {
    // the knot: beside the picture's lower right corner, wherever there is more room
    vec2 corner = size - margin;
    vec2 knot = size.x > size.y ? corner + vec2(38.0, -40.0) : corner + vec2(-52.0, 44.0);
    a = knot + aEnds.xy;
    b = knot + aEnds.zw;
  }
  vec2 d = b - a;
  float len = max(length(d), 0.001);
  vec2 dir = d / len;
  vec2 n = vec2(-dir.y, dir.x);
  float grow = uShadow > 0.5 ? 1.8 : 1.0;
  float r = aColour.w * 0.5 * grow;
  float end = float(gl_VertexID >> 1);
  float s = (gl_VertexID & 1) == 1 ? 1.0 : -1.0;
  float pad = r + 1.5;
  vec2 q = mix(a, b, end) + dir * (end * 2.0 - 1.0) * pad + n * s * pad;
  vQ = q;
  vP = vec2(mix(-pad, len + pad, end), s * pad) / r;
  vLen = len / r;
  vColour = aColour.rgb;
  vKind = aAnchor.w;
  vAge = uT - aTime.x;
  vec2 cp = q + (uShadow > 0.5 ? vec2(2.6, 4.0) : vec2(0.0));
  vec2 px = (cp * unit - uResolution * 0.5) * uZoom + uResolution * 0.5;
  bool live = uT >= aTime.x && uT < aTime.y && !(uShadow > 0.5 && aAnchor.w > 0.5);
  gl_Position = live ? vec4(px.x / uResolution.x * 2.0 - 1.0, 1.0 - px.y / uResolution.y * 2.0, 0.0, 1.0) : vec4(2, 2, 2, 1);
}`;

const STITCH_FRAG = `#version 300 es
precision highp float;
in vec2 vP; in float vLen; in vec3 vColour; in vec2 vQ; in float vKind; in float vAge;
uniform float uShadow, uMix;
out vec4 outColor;
${COMMON}
void main(){
  float d = length(vec2(vP.x - clamp(vP.x, 0.0, vLen), vP.y));
  float aa = max(fwidth(d), 0.02);
  float alpha = 1.0 - smoothstep(1.0 - aa, 1.0 + aa, d);
  if (uShadow > 0.5) {
    outColor = vec4(0.0, 0.0, 0.0, (1.0 - smoothstep(0.3, 1.0, d)) * 0.55 * uMix);
    return;
  }
  if (vKind > 0.5) {                                   // the sparkle: real light
    float flash = smoothstep(0.0, 0.05, vAge) * exp(-max(vAge - 0.08, 0.0) * 11.0);
    float taper = 1.0 - clamp(vP.x / max(vLen, 0.01), 0.0, 1.0);
    outColor = vec4(vec3(5.0, 4.4, 3.2), alpha * flash * (0.3 + 0.7 * taper) * uMix);
    return;
  }
  // a rounded, twisted thread lit from the upper left, resting on the folds
  float round_ = sqrt(max(1.0 - 0.8 * d * d, 0.0));
  float twist = 0.86 + 0.2 * sin(vP.x * 2.3 + vP.y * 2.0);
  float lit = (0.5 + 0.62 * round_) * twist * (1.0 + 0.2 * folds(vQ));
  float sheen = 0.14 * exp(-pow((vP.y + 0.35) * 2.6, 2.0));
  outColor = vec4(untone(vColour * lit + sheen * (vColour + 0.15)), alpha * uMix);
}`;

export function createQuilt(): QuiltPass {
  let gl: WebGL2RenderingContext;
  let cloth: Program;
  let stitch: Program;
  const vaos: WebGLVertexArrayObject[] = [];
  const buffers: WebGLBuffer[] = [];
  const counts = [0, 0];

  return {
    init(context) {
      gl = context;
      cloth = createProgram(gl, FULLSCREEN_VERT, CLOTH, 'quilt cloth');
      stitch = createProgram(gl, STITCH_VERT, STITCH_FRAG, 'quilt stitch');
      for (let o = 0; o < 2; o++) {
        const data = buildBorder(o === 1);
        counts[o] = data.length / STITCH_FLOATS;
        vaos[o] = gl.createVertexArray();
        buffers[o] = gl.createBuffer();
        gl.bindVertexArray(vaos[o]);
        gl.bindBuffer(gl.ARRAY_BUFFER, buffers[o]);
        gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
        for (let loc = 0; loc < 4; loc++) {
          gl.enableVertexAttribArray(loc);
          gl.vertexAttribPointer(loc, loc === 3 ? 2 : 4, gl.FLOAT, false, STITCH_FLOATS * 4, loc * 16);
          gl.vertexAttribDivisor(loc, 1);
        }
        gl.bindVertexArray(null);
      }
    },
    draw(frame: Frame, source: WebGLTexture) {
      const { width, height, portrait } = frame.viewport;
      const t = frame.t;
      const p = easeInOut(clamp((t - 56) / 2.6));
      // reduced motion: no pull-back, the finished quilt fades in over the picture
      const scale = frame.reducedMotion ? SHRINK : 1 - (1 - SHRINK) * p;
      const zoom = scale / SHRINK;
      const mix = frame.reducedMotion ? p : clamp((t - 56) / 0.5);
      const weave = frame.reducedMotion ? 1 : clamp(p * 1.6);

      cloth.use();
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, source);
      gl.uniform1i(cloth.u('uTex'), 0);
      gl.uniform2f(cloth.u('uResolution'), width, height);
      gl.uniform1f(cloth.u('uScale'), scale);
      gl.uniform1f(cloth.u('uZoom'), zoom);
      gl.uniform1f(cloth.u('uMix'), mix);
      gl.uniform1f(cloth.u('uCloth'), weave);
      gl.uniform1f(cloth.u('uT'), t);
      gl.uniform3f(cloth.u('uColour'), NIGHT.cloth[0], NIGHT.cloth[1], NIGHT.cloth[2]);
      gl.uniform3f(cloth.u('uFold'), NIGHT.clothFold[0], NIGHT.clothFold[1], NIGHT.clothFold[2]);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      const o = portrait ? 1 : 0;
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
      stitch.use();
      gl.uniform2f(stitch.u('uResolution'), width, height);
      gl.uniform1f(stitch.u('uZoom'), zoom);
      gl.uniform1f(stitch.u('uT'), t);
      gl.uniform1f(stitch.u('uMix'), mix);
      gl.bindVertexArray(vaos[o]);
      for (let shadow = 1; shadow >= 0; shadow--) {
        gl.uniform1f(stitch.u('uShadow'), shadow);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, counts[o]);
      }
      gl.bindVertexArray(null);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.disable(gl.BLEND);
    },
    dispose() {
      cloth.dispose();
      stitch.dispose();
      for (let o = 0; o < 2; o++) {
        gl.deleteVertexArray(vaos[o]);
        gl.deleteBuffer(buffers[o]);
      }
    },
  };
}
