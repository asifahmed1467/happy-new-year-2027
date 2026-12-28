// Scenery layers. Stage 1: the night gradient only.
import type { FilmLayers, Layer } from '../core/contracts';
import { NIGHT } from '../core/colors';
import { createProgram, FULLSCREEN_VERT, type Program } from '../gl/program';

type SceneryLayers = Pick<FilmLayers, 'sky' | 'farTowers' | 'skyline' | 'tower' | 'river' | 'boats' | 'lanterns'>;

const SKY = `#version 300 es
precision highp float;
in vec2 vUv;
uniform vec3 uTop, uLow;
out vec4 outColor;
void main(){ outColor = vec4(mix(uLow, uTop, smoothstep(0.1, 1.0, vUv.y)), 1.0); }`;

const none = (): Layer => ({ reflects: false, init() {}, draw() {}, dispose() {} });

export function createScenery(): SceneryLayers {
  let gl: WebGL2RenderingContext;
  let program: Program;
  const sky: Layer = {
    reflects: true,
    init(context) {
      gl = context;
      program = createProgram(gl, FULLSCREEN_VERT, SKY, 'sky');
    },
    draw() {
      program.use();
      gl.uniform3f(program.u('uTop'), NIGHT.top[0], NIGHT.top[1], NIGHT.top[2]);
      gl.uniform3f(program.u('uLow'), NIGHT.low[0], NIGHT.low[1], NIGHT.low[2]);
      gl.bindVertexArray(null);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    dispose: () => program.dispose(),
  };
  return { sky, farTowers: none(), skyline: none(), tower: none(), river: none(), boats: none(), lanterns: none() };
}
