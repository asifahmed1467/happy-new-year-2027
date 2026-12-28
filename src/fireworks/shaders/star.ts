export const STAR_VERT = `#version 300 es
precision highp float;
// per-vertex: aS = 0 at the glowing head, 1 at the end of the tail; aSide = -1 or +1
layout(location=0) in vec2 aRibbon;      // (aS, aSide)
// per-star (instanced)
layout(location=1) in vec4 aVel;         // xyz = launch velocity (world units/s), w = life multiplier
layout(location=2) in vec4 aSeed;        // four randoms 0..1
layout(location=3) in float aChild;      // crossette: which of the four children (0..3); else 0
uniform mat4  uViewProj;
uniform vec2  uResolution;               // drawing-buffer pixels
uniform float uPxScale;                  // 1 when the short side is 2160 px
uniform vec3  uCenter;                   // burst point
uniform float uAge, uLife, uDrag, uGravity, uTail, uWidth, uStitch;
uniform float uSplit;                    // crossette: split time as a fraction of life; 0 = never
uniform vec2  uVScale;                   // stretches the launch velocity (comets in portrait)
uniform float uCore;                     // radius within which the threads are dimmed; 0 = off
uniform float uEmberAt;                  // age at which the shell crumbles into a few falling embers
uniform float uCurl;                     // sideways bend of the path (comets)
uniform vec2  uOpen;                     // brightness of a newborn shell, seconds until full
out float vS; out float vSide; out float vThread; out float vHeat; out float vFade; out float vWorldY; out vec4 vSeed;

// exact solution of  v' = -k v - g  (no integration, no per-frame state)
vec3 flight(vec3 from, vec3 v0, float t){
  float e = (1.0 - exp(-uDrag * t)) / uDrag;
  vec3 p = from + v0 * e;
  p.y -= (uGravity / uDrag) * (t - e);
  return p;
}
vec3 v0;                                 // launch velocity of this star
vec3 splitPos, childVel;                 // crossette: state of the children
float splitT;
vec3 starPos(float t){
  vec3 p = t <= splitT ? flight(uCenter, v0, t) : flight(splitPos, childVel, t - splitT);
  float drop = max(t - uEmberAt, 0.0);
  p.y -= 4.0 * drop * drop;
  if (uCurl > 0.0) p.x += uCurl * (v0.x / max(length(v0), 1.0) * 1.3 + (aSeed.y - 0.5)) * t * t;
  return p;
}
void main(){
  float life  = uLife * aVel.w;
  float s     = aRibbon.x;
  float emitT = max(uAge - s * uTail, 0.0);          // when this bit of thread was laid down
  v0 = aVel.xyz * vec3(uVScale.x, uVScale.y, uVScale.x);
  splitT = 1e6;
  float shown = 1.0;
  if (uSplit > 0.0) {
    splitT = uSplit * life;
    splitPos = flight(uCenter, v0, splitT);
    float ek = exp(-uDrag * splitT);
    vec3 v = v0 * ek - vec3(0.0, (uGravity / uDrag) * (1.0 - ek), 0.0);   // parent velocity at the split
    float ang = atan(v.y, v.x) + 0.7853982 + aChild * 1.5707963;          // four ways, at right angles
    childVel = v * 0.6 + vec3(cos(ang), sin(ang), 0.0) * 17.0;
    // child 0 also carries the parent's trail; the other three are born at the split
    if (aChild > 0.5) { shown = step(splitT, uAge); emitT = max(emitT, min(splitT, uAge)); }
  }
  vec3 here = starPos(emitT);
  vec4 a = uViewProj * vec4(here, 1.0);
  vec4 b = uViewProj * vec4(starPos(emitT + 0.02), 1.0);
  vec2 d = (b.xy / b.w - a.xy / a.w) * uResolution;
  vec2 n = length(d) > 1e-4 ? normalize(vec2(-d.y, d.x)) : vec2(0.0, 1.0);
  float px   = uWidth * uPxScale * mix(1.0, 0.35, s) * mix(0.55, 1.0, smoothstep(0.0, 0.5, uAge));
  float wide = max(px, 1.25);                        // never thinner than 1.25 px: no shimmer
  a.xy += n * aRibbon.y * wide / uResolution * 2.0 * a.w;
  gl_Position = a;

  float tp = min(emitT, splitT);
  float e = (1.0 - exp(-uDrag * tp)) / uDrag;
  float arc = length(v0) * e + (uGravity / uDrag) * (tp - e);
  if (emitT > splitT) arc += length(childVel) * (1.0 - exp(-uDrag * (emitT - splitT))) / uDrag;
  vThread = arc / uStitch + aSeed.x;
  vS = s; vSide = aRibbon.y; vSeed = aSeed; vWorldY = here.y;
  vHeat = 0.3 * exp(-uAge * 8.0);                    // only a breath of heat: the break keeps its thread colour
  if (emitT > splitT) vHeat = 0.8 * exp(-(emitT - splitT) * 7.0);
  float x = clamp(uAge / life, 0.0, 1.0);
  vFade = (1.0 - smoothstep(0.62, 1.0, x)) * step(0.0, uAge) * (px / wide) * shown;
  // where a thousand threads converge, dim them: the middle of the curtain must stay gold, not white
  if (uCore > 0.0) vFade *= mix(0.1, 1.0, smoothstep(0.0, uCore, length(here - uCenter)));
  // a newborn shell is as dim as it is small
  vFade *= mix(0.45, 1.0, smoothstep(0.0, 0.35, uAge));
  // at the break only some threads are lit, so it reads as separate rays opening, not as a ball of light
  vFade *= mix(aSeed.w < 0.14 ? 2.0 : 0.04, 1.0, smoothstep(0.1, uOpen.y * 0.75, uAge));
  // crumbling: most stars go out, a few stay on as brighter embers
  float crumble = smoothstep(0.0, 0.8, uAge - uEmberAt);
  vFade *= aSeed.z < 0.09 ? 1.0 + 0.8 * crumble : 1.0 - crumble;
}`;

export const STAR_FRAG = `#version 300 es
precision highp float;
in float vS; in float vSide; in float vThread; in float vHeat; in float vFade; in float vWorldY; in vec4 vSeed;
uniform vec3  uHot, uThread, uEmber;                 // LINEAR colours
uniform float uIntensity, uAge, uTwinkle, uClipY;
uniform vec2  uOpen;                                 // brightness of a newborn shell, seconds until full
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
  col = mix(col, uHot, clamp(vHeat + head * 0.25, 0.0, 1.0));
  float tw = mix(1.0, 0.35 + 0.65 * step(0.5, fract(uAge * (6.0 + 5.0 * vSeed.y) + vSeed.z)), uTwinkle);
  float lum = (tail * dash * 1.5 + head * mix(0.9, 2.7, smoothstep(0.0, 0.7, uAge))) * edge * vFade * tw;
  // hundreds of stars overlap at the break: hold them back until they have spread, so gold never burns to white
  float open = mix(uOpen.x, 1.0, smoothstep(0.1, uOpen.y, uAge));
  outColor = vec4(col * lum * uIntensity * open, 1.0);
}`;
