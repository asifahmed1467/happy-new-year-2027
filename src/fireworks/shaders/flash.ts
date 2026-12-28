// Soft radial glow at the break: full at age 0, gone by 0.18 s, diameter at most 15% of screen height.
export const FLASH_VERT = `#version 300 es
precision highp float;
uniform mat4 uViewProj;
uniform vec3 uCenter;
uniform vec2 uResolution;
uniform float uRadiusPx;
out vec2 vP;
void main(){
  vec2 c = vec2((gl_VertexID & 1) == 1 ? 1.0 : -1.0, (gl_VertexID & 2) == 2 ? 1.0 : -1.0);
  vec4 p = uViewProj * vec4(uCenter, 1.0);
  p.xy += c * uRadiusPx / uResolution * 2.0 * p.w;
  gl_Position = p;
  vP = c;
}`;

export const FLASH_FRAG = `#version 300 es
precision highp float;
in vec2 vP;
uniform vec3 uColor;
out vec4 outColor;
void main(){
  float r = length(vP);
  float g = exp(-r * r * 7.0) * max(1.0 - r, 0.0);
  outColor = vec4(uColor * g, 1.0);
}`;
