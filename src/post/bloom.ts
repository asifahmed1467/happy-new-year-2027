// 6-level HDR bloom: 13-tap downsample, tent-filter upsample, no hard threshold.
import { createProgram, FULLSCREEN_VERT, type Program } from '../gl/program';
import { createTarget, type Target } from '../gl/targets';

const DOWN = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uTex;
uniform vec2 uTexel;
out vec4 outColor;
vec3 s(float x, float y){ return texture(uTex, vUv + vec2(x, y) * uTexel).rgb; }
void main(){
  vec3 c = s(0.0,0.0) * 0.125;
  c += (s(-2.0,2.0) + s(2.0,2.0) + s(-2.0,-2.0) + s(2.0,-2.0)) * 0.03125;
  c += (s(0.0,2.0) + s(-2.0,0.0) + s(2.0,0.0) + s(0.0,-2.0)) * 0.0625;
  c += (s(-1.0,1.0) + s(1.0,1.0) + s(-1.0,-1.0) + s(1.0,-1.0)) * 0.125;
  outColor = vec4(c, 1.0);
}`;

const UP = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uTex;
uniform vec2 uTexel;
out vec4 outColor;
vec3 s(float x, float y){ return texture(uTex, vUv + vec2(x, y) * uTexel).rgb; }
void main(){
  vec3 c = s(0.0,0.0) * 4.0;
  c += (s(0.0,1.0) + s(-1.0,0.0) + s(1.0,0.0) + s(0.0,-1.0)) * 2.0;
  c += s(-1.0,1.0) + s(1.0,1.0) + s(-1.0,-1.0) + s(1.0,-1.0);
  outColor = vec4(c / 16.0, 1.0);
}`;

const COMBINE = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uScene, uBloom;
uniform float uStrength;
out vec4 outColor;
void main(){ outColor = vec4(texture(uScene, vUv).rgb + texture(uBloom, vUv).rgb * uStrength, 1.0); }`;

export const BLOOM_STRENGTH = 0.065;

export interface Bloom {
  /** writes scene + bloom into `out` */
  apply(scene: Target, out: Target, levels: number): void;
  dispose(): void;
}

export function createBloom(gl: WebGL2RenderingContext, hdr: boolean): Bloom {
  const down: Program = createProgram(gl, FULLSCREEN_VERT, DOWN, 'bloom down');
  const up: Program = createProgram(gl, FULLSCREEN_VERT, UP, 'bloom up');
  const combine: Program = createProgram(gl, FULLSCREEN_VERT, COMBINE, 'bloom combine');
  const chain: Target[] = Array.from({ length: 6 }, () => createTarget(gl, hdr));

  function pass(p: Program, src: WebGLTexture, sw: number, sh: number, dst: Target): void {
    gl.bindFramebuffer(gl.FRAMEBUFFER, dst.fbo);
    gl.viewport(0, 0, dst.width, dst.height);
    gl.bindTexture(gl.TEXTURE_2D, src);
    gl.uniform2f(p.u('uTexel'), 1 / sw, 1 / sh);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  return {
    apply(scene, out, levels) {
      const n = Math.min(levels, chain.length);
      let w = scene.width, h = scene.height;
      for (let i = 0; i < n; i++) {
        w = Math.max(2, w >> 1);
        h = Math.max(2, h >> 1);
        chain[i].resize(w, h);
      }
      gl.activeTexture(gl.TEXTURE0);
      gl.disable(gl.BLEND);
      down.use();
      gl.uniform1i(down.u('uTex'), 0);
      pass(down, scene.tex, scene.width, scene.height, chain[0]);
      for (let i = 1; i < n; i++) pass(down, chain[i - 1].tex, chain[i - 1].width, chain[i - 1].height, chain[i]);
      gl.enable(gl.BLEND);
      up.use();
      gl.uniform1i(up.u('uTex'), 0);
      for (let i = n - 1; i > 0; i--) pass(up, chain[i].tex, chain[i].width, chain[i].height, chain[i - 1]);
      gl.disable(gl.BLEND);
      combine.use();
      gl.bindFramebuffer(gl.FRAMEBUFFER, out.fbo);
      gl.viewport(0, 0, out.width, out.height);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, chain[0].tex);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, scene.tex);
      gl.uniform1i(combine.u('uScene'), 0);
      gl.uniform1i(combine.u('uBloom'), 1);
      gl.uniform1f(combine.u('uStrength'), BLOOM_STRENGTH * (6 / n));
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.enable(gl.BLEND);
    },
    dispose() {
      chain.forEach((t) => t.dispose());
      down.dispose();
      up.dispose();
      combine.dispose();
    },
  };
}
