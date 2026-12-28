// A thin stitched gold trail that rises for 1.6 s, easing out, with a slight sideways wobble.
export const ROCKET_VERT = `#version 300 es
precision highp float;
layout(location=0) in vec2 aRibbon;
uniform mat4 uViewProj;
uniform vec2 uResolution;
uniform float uPxScale, uAge, uRise, uSeed;   // uAge: seconds since launch
uniform float uFall;                           // 1: a falling ember (gathers speed) instead of a rocket
uniform vec3 uFrom, uTo;
out float vS; out float vSide; out float vThread; out float vAlpha; out float vWorldY;
vec3 path(float t){
  float u = clamp(t / uRise, 0.0, 1.0);
  float h = mix(1.0 - (1.0 - u) * (1.0 - u), u * u, uFall);
  vec3 p = mix(uFrom, uTo, h);
  p.x += sin(t * 11.0 + uSeed) * 0.35 * (1.0 - u) * u * 4.0;
  return p;
}
void main(){
  float s = aRibbon.x;
  float emit = clamp(uAge - s * 0.55, 0.0, uRise);
  vec3 here = path(emit);
  vec4 a = uViewProj * vec4(here, 1.0);
  vec4 b = uViewProj * vec4(path(emit + 0.02), 1.0);
  vec2 d = (b.xy / b.w - a.xy / a.w) * uResolution;
  vec2 n = length(d) > 1e-4 ? normalize(vec2(-d.y, d.x)) : vec2(1.0, 0.0);
  float px = 2.6 * uPxScale * mix(1.0, 0.4, s);
  float wide = max(px, 1.25);
  a.xy += n * aRibbon.y * wide / uResolution * 2.0 * a.w;
  gl_Position = a;
  float u = emit / uRise;
  vThread = length(uTo - uFrom) * mix(1.0 - (1.0 - u) * (1.0 - u), u * u, uFall) / 0.9;
  vS = s; vSide = aRibbon.y; vWorldY = here.y;
  vAlpha = (px / wide) * step(0.0, uAge) * (1.0 - smoothstep(uRise, uRise + 0.35, uAge));
}`;

export const ROCKET_FRAG = `#version 300 es
precision highp float;
in float vS; in float vSide; in float vThread; in float vAlpha; in float vWorldY;
uniform vec3 uHot, uThread;
uniform float uClipY, uIntensity;
out vec4 outColor;
void main(){
  if (vWorldY < uClipY) discard;
  float c = fract(vThread);
  float aa = fwidth(vThread) + 0.04;
  float dash = smoothstep(0.0, aa, c) * (1.0 - smoothstep(0.64, 0.64 + aa, c));
  float edge = 1.0 - smoothstep(0.35, 1.0, abs(vSide));
  float head = exp(-max(vS, 0.0) * 70.0);
  float tail = pow(max(1.0 - vS, 0.0), 2.0);
  vec3 col = mix(uThread, uHot, head);
  outColor = vec4(col * (tail * dash * 0.8 + head * 1.5) * edge * vAlpha * uIntensity, 1.0);
}`;
