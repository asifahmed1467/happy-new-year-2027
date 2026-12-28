import type { QuiltPass } from '../core/contracts';
import { createProgram, FULLSCREEN_VERT, type Program } from '../gl/program';

const COPY = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uTex;
out vec4 outColor;
void main(){ outColor = texture(uTex, vUv); }`;

export function createQuilt(): QuiltPass {
  let gl: WebGL2RenderingContext;
  let program: Program;
  return {
    init(context) {
      gl = context;
      program = createProgram(gl, FULLSCREEN_VERT, COPY, 'quilt');
    },
    draw(_frame, source) {
      program.use();
      gl.bindTexture(gl.TEXTURE_2D, source);
      gl.uniform1i(program.u('uTex'), 0);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    dispose: () => program.dispose(),
  };
}
