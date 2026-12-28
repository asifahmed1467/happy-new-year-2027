// exposure -> tone map -> vignette -> grain -> sRGB -> dither
import { createProgram, FULLSCREEN_VERT } from '../gl/program';
import type { Target } from '../gl/targets';

const FRAG = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uTex;
uniform float uExposure, uSeed;
out vec4 outColor;
float hash(vec2 p){
  vec3 q = fract(vec3(p.xyx) * 0.1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
void main(){
  vec3 c = max(texture(uTex, vUv).rgb, 0.0) * uExposure;
  c = 1.0 - exp(-c * 1.15);
  vec2 v = vUv - 0.5;
  c *= 1.0 - 0.08 * smoothstep(0.25, 0.75, length(v));
  vec2 px = gl_FragCoord.xy;
  c *= 1.0 + (hash(px + uSeed * 61.7) - 0.5) * 0.024;                       // 1.2% grain
  c = mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
  c += (hash(px * 1.37 + uSeed * 13.1) + hash(px * 0.71 + 91.3 + uSeed * 7.9) - 1.0) / 255.0; // triangular dither
  outColor = vec4(c, 1.0);
}`;

export interface Composite {
  apply(src: Target, width: number, height: number, exposure: number, t: number): void;
  dispose(): void;
}

export function createComposite(gl: WebGL2RenderingContext): Composite {
  const p = createProgram(gl, FULLSCREEN_VERT, FRAG, 'composite');
  return {
    apply(src, width, height, exposure, t) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, width, height);
      gl.disable(gl.BLEND);
      p.use();
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, src.tex);
      gl.uniform1i(p.u('uTex'), 0);
      gl.uniform1f(p.u('uExposure'), exposure);
      gl.uniform1f(p.u('uSeed'), (Math.round(t * 60) % 997) / 997);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.enable(gl.BLEND);
    },
    dispose: () => p.dispose(),
  };
}
