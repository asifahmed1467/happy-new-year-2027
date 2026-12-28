export const STAR_VERT = `#version 300 es
precision highp float;
// per-vertex: aS = 0 at the glowing head, 1 at the end of the tail; aSide = -1 or +1
layout(location=0) in vec2 aRibbon;      // (aS, aSide)
// per-star (instanced)
layout(location=1) in vec4 aVel;         // xyz = launch velocity (world units/s), w = life multiplier
layout(location=2) in vec4 aSeed;        // four randoms 0..1
uniform mat4  uViewProj;
uniform vec2  uResolution;               // drawing-buffer pixels
uniform float uPxScale;                  // 1 when the short side is 2160 px
uniform vec3  uCenter;                   // burst point
uniform float uAge, uLife, uDrag, uGravity, uTail, uWidth, uStitch;
out float vS; out float vSide; out float vThread; out float vHeat; out float vFade; out float vWorldY; out vec4 vSeed;

// exact solution of  v' = -k v - g  (no integration, no per-frame state)
vec3 starPos(float t){
  float e = (1.0 - exp(-uDrag * t)) / uDrag;
  vec3 p = uCenter + aVel.xyz * e;
  p.y -= (uGravity / uDrag) * (t - e);
  return p;
}
void main(){
  float life  = uLife * aVel.w;
  float s     = aRibbon.x;
  float emitT = max(uAge - s * uTail, 0.0);          // when this bit of thread was laid down
  vec3 here = starPos(emitT);
  vec4 a = uViewProj * vec4(here, 1.0);
  vec4 b = uViewProj * vec4(starPos(emitT + 0.02), 1.0);
  vec2 d = (b.xy / b.w - a.xy / a.w) * uResolution;
  vec2 n = length(d) > 1e-4 ? normalize(vec2(-d.y, d.x)) : vec2(0.0, 1.0);
  float px   = uWidth * uPxScale * mix(1.0, 0.35, s);
  float wide = max(px, 1.25);                        // never thinner than 1.25 px: no shimmer
  a.xy += n * aRibbon.y * wide / uResolution * 2.0 * a.w;
  gl_Position = a;

  float e = (1.0 - exp(-uDrag * emitT)) / uDrag;
  vThread = (length(aVel.xyz) * e + (uGravity / uDrag) * (emitT - e)) / uStitch + aSeed.x;
  vS = s; vSide = aRibbon.y; vSeed = aSeed; vWorldY = here.y;
  vHeat = exp(-emitT * 5.5);                         // white-hot at the break, coloured after
  float x = clamp(uAge / life, 0.0, 1.0);
  vFade = (1.0 - smoothstep(0.62, 1.0, x)) * step(0.0, uAge) * (px / wide);
}`;

export const STAR_FRAG = `#version 300 es
precision highp float;
in float vS; in float vSide; in float vThread; in float vHeat; in float vFade; in float vWorldY; in vec4 vSeed;
uniform vec3  uHot, uThread, uEmber;                 // LINEAR colours
uniform float uIntensity, uAge, uTwinkle, uClipY;
out vec4 outColor;
void main(){
  if (vWorldY < uClipY) discard;                     // stars go out at the waterline
  // running stitch: 64% thread, 36% gap, soft ends, antialiased at any resolution
  float c  = fract(vThread);
  float aa = fwidth(vThread) + 0.04;
  float dash = smoothstep(0.0, aa, c) * (1.0 - smoothstep(0.64, 0.64 + aa, c));
  dash = mix(dash, 0.64, smoothstep(0.5, 1.0, fwidth(vThread)));   // too small to resolve: average
  float edge = 1.0 - smoothstep(0.35, 1.0, abs(vSide));
  float tail = pow(max(1.0 - vS, 0.0), 1.6);       // max() is essential: pow(negative) = NaN = black squares
  float head = exp(-max(vS, 0.0) * 42.0);
  vec3 col = mix(uThread, uEmber, smoothstep(0.15, 0.95, vS));
  col = mix(col, uHot, clamp(vHeat + head * 0.35, 0.0, 1.0));
  float tw = mix(1.0, 0.35 + 0.65 * step(0.5, fract(uAge * (6.0 + 5.0 * vSeed.y) + vSeed.z)), uTwinkle);
  float lum = (tail * dash * 1.5 + head * 2.7) * edge * vFade * tw;
  // hundreds of stars overlap at the break: hold them back until they have spread, so gold never burns to white
  float open = mix(0.05, 1.0, smoothstep(0.1, 2.3, uAge));
  outColor = vec4(col * lum * uIntensity * open, 1.0);
}`;
