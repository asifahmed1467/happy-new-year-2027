// Large soft noise sprites, tinted by the shell's ember colour, drifting right. Felt rather than seen.
export const SMOKE_VERT = `#version 300 es
precision highp float;
uniform mat4 uViewProj;
uniform vec3 uCenter;
uniform float uAge, uSeed, uSpread;
out vec2 vP; out vec2 vNoise;
float hash(float n){ return fract(sin(n) * 43758.5453); }
void main(){
  vec2 c = vec2((gl_VertexID & 1) == 1 ? 1.0 : -1.0, (gl_VertexID & 2) == 2 ? 1.0 : -1.0);
  float n = uSeed + float(gl_InstanceID) * 17.31;
  float a = hash(n) * 6.2831853;
  float d = sqrt(hash(n + 1.7)) * uSpread * (1.0 - exp(-uAge * 2.0));
  vec3 p = uCenter + vec3(cos(a) * d, sin(a) * d * 0.7, (hash(n + 3.1) - 0.5) * uSpread);
  p.x += uAge * (1.2 + 1.0 * hash(n + 5.3));                // the night wind
  p.y -= uAge * 0.5;
  float size = uSpread * (0.45 + 0.35 * hash(n + 7.9)) * (0.7 + 0.12 * uAge);
  p.xy += c * size;
  gl_Position = uViewProj * vec4(p, 1.0);
  vP = c;
  vNoise = c * 2.2 + vec2(hash(n + 9.1), hash(n + 11.3)) * 40.0 - vec2(uAge * 0.18, 0.0);
}`;

export const SMOKE_FRAG = `#version 300 es
precision highp float;
in vec2 vP; in vec2 vNoise;
uniform vec3 uColor;
out vec4 outColor;
float hash(vec2 p){
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
float noise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0)), f.x), f.y);
}
void main(){
  float soft = max(1.0 - dot(vP, vP), 0.0);
  float n = noise(vNoise) * 0.57 + noise(vNoise * 2.1) * 0.29 + noise(vNoise * 4.3) * 0.14;
  outColor = vec4(uColor * (soft * soft * smoothstep(0.25, 0.85, n)), 1.0);
}`;
