// The word burst: stitched letter strokes that live in velocity space, so every letter rides the same
// motion formula as a star. Each instance is one straight piece of a stroke.
export const WORD_VERT = `#version 300 es
precision highp float;
layout(location=0) in vec4 aSeg;         // velocity at both ends: ax, ay, bx, by
layout(location=1) in vec4 aData;        // arc length at A and at B (velocity units), brightness weight, sag
uniform mat4 uViewProj;
uniform vec2 uResolution;
uniform float uPxScale, uWidth, uStitch, uAge, uDrag, uGravity, uFit;
uniform vec3 uCenter;
out float vSide; out float vThread; out float vWeight; out float vWorldY; out float vAlpha;
void main(){
  float end  = float(gl_VertexID >> 1);
  float side = (gl_VertexID & 1) == 1 ? 1.0 : -1.0;
  float e = (1.0 - exp(-uDrag * uAge)) / uDrag;
  vec3 drop = vec3(0.0, (uGravity / uDrag) * (uAge - e) * aData.w, 0.0);
  vec3 wa = uCenter + vec3(aSeg.xy * uFit * e, 0.0) - drop;
  vec3 wb = uCenter + vec3(aSeg.zw * uFit * e, 0.0) - drop;
  vec4 a = uViewProj * vec4(wa, 1.0);
  vec4 b = uViewProj * vec4(wb, 1.0);
  vec2 d = (b.xy / b.w - a.xy / a.w) * uResolution;
  float len = length(d);
  vec2 t = len > 1e-4 ? d / len : vec2(1.0, 0.0);
  float px = uWidth * uPxScale;
  float wide = max(px, 1.25);
  vec4 p = mix(a, b, end);
  // half a width past each end closes the joints
  p.xy += (vec2(-t.y, t.x) * side + t * (end * 2.0 - 1.0) * 0.4) * wide / uResolution * 2.0 * p.w;
  gl_Position = p;
  vSide = side; vWeight = aData.z; vAlpha = px / wide;
  vThread = mix(aData.x, aData.y, end) / uDrag / uStitch;
  vWorldY = mix(wa.y, wb.y, end);
}`;

export const WORD_FRAG = `#version 300 es
precision highp float;
in float vSide; in float vThread; in float vWeight; in float vWorldY; in float vAlpha;
uniform vec3 uHot, uThread, uEmber;
uniform float uIntensity, uAge, uLife, uClipY;
out vec4 outColor;
void main(){
  if (vWorldY < uClipY) discard;
  float c = fract(vThread);
  float aa = fwidth(vThread) + 0.04;
  float dash = smoothstep(0.0, aa, c) * (1.0 - smoothstep(0.72, 0.72 + aa, c));
  dash = mix(dash, 0.72, smoothstep(0.5, 1.0, fwidth(vThread)));
  float edge = 1.0 - smoothstep(0.35, 1.0, abs(vSide));
  float x = clamp(uAge / uLife, 0.0, 1.0);
  vec3 col = mix(uHot, uThread, smoothstep(0.05, 0.55, uAge));
  col = mix(col, uEmber, smoothstep(0.7, 1.0, x));
  float fade = (1.0 - smoothstep(0.68, 1.0, x)) * mix(0.08, 1.0, smoothstep(0.05, 0.9, uAge));
  outColor = vec4(col * (dash * edge * vAlpha * vWeight * fade * uIntensity), 1.0);
}`;
