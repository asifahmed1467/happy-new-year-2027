// Scene 7: the National Martyrs' Memorial sewn in thread, and the loose threads that fly off it.
import { mat4, vec3 } from 'gl-matrix';
import type { Layer } from '../core/contracts';
import { clamp, smoothstep } from '../core/ease';
import { mulberry32 } from '../core/rng';
import { createProgram, type Program } from '../gl/program';
import { createStitchSet, type StitchLine, type StitchSet } from '../gl/stitch';
import { createSprites, GLOW, light, litStyle, MARIGOLD, RICE, VERMILION, type SpriteStyle, type Sprites } from './common';
import { memorial, spread, type MemorialLine } from './memorialShape';

const towerHeight = (portrait: boolean): number => (portrait ? 59 : 46);

const sewSpan = (l: MemorialLine): StitchLine => {
  let max = 0;
  for (const p of l.pts) max = Math.max(max, p[1]);
  return {
    pts: l.pts,
    weight: l.w,
    sew: [39.5 + 1.85 * l.y0, 39.5 + 1.85 * max + 0.15],          // ground up
    unpick: [46.2 + 0.9 * (1 - max), 46.2 + 0.9 * (1 - l.y0) + 0.2], // top down
  };
};

const ROCKETS = 14;
const TRAIL = 22;

const ROCKET_VERT = `#version 300 es
precision highp float;
layout(location=0) in vec4 aStart; // position (unit tower), launch time
layout(location=1) in vec4 aVel;   // drift x, rise, sway, seed
uniform mat4 uViewProj, uModel;
uniform vec2 uResolution;
uniform float uT, uPx, uHeight;
out float vA; out vec2 vQ;
void main(){
  int inst = gl_InstanceID % ${TRAIL};
  float k = float(inst) / ${TRAIL}.0;
  float age = uT - aStart.w - k * 0.2;
  vec2 q = vec2(float(gl_VertexID & 1), float(gl_VertexID >> 1)) * 2.0 - 1.0;
  float u = clamp(age / 1.05, 0.0, 1.0);
  float e = u * (1.7 - 0.7 * u);
  vec3 p = (uModel * vec4(aStart.xyz, 1.0)).xyz;
  p.x += aVel.x * e * uHeight + sin(age * 11.0 + aVel.w * 30.0) * aVel.z * (0.3 + k);
  p.y += aVel.y * e * uHeight;
  vec4 c = uViewProj * vec4(p, 1.0);
  float size = max(1.6, (inst == 0 ? 13.0 : 8.0 * (1.0 - k) + 3.0) * uPx);
  c.xy += q * size / uResolution * 2.0 * c.w;
  gl_Position = age > 0.0 && age < 1.05 ? c : vec4(2.0, 2.0, 2.0, 1.0);
  float dash = step(mod(float(inst), 7.0), 4.5);
  vA = (inst == 0 ? 3.0 : (1.0 - k) * (1.0 - k) * 0.8 * dash) * (1.0 - smoothstep(0.7, 1.05, age));
  vQ = q;
}`;

const ROCKET_FRAG = `#version 300 es
precision highp float;
in float vA; in vec2 vQ;
uniform vec3 uColor;
out vec4 outColor;
void main(){ outColor = vec4(uColor * vA * max(exp(-dot(vQ, vQ) * 4.0) - 0.018, 0.0), 1.0); }`;

export function createTower(): Layer {
  let gl: WebGL2RenderingContext;
  let frameSet: StitchSet, braceSet: StitchSet, platformSet: StitchSet;
  let halo: Sprites, one: Sprites;
  let rocket: Program;
  let vao: WebGLVertexArrayObject;
  let buf: WebGLBuffer;
  const model = mat4.create();
  const move = vec3.create();
  const scale = vec3.create();
  const frameStyle = litStyle(2.8, 0.02);
  const braceStyle = litStyle(1.6, 0.05);
  const platformStyle = litStyle(3.0, 0.014, MARIGOLD.hot);
  const haloStyle: SpriteStyle = { shape: GLOW, color: MARIGOLD.main, intensity: 0 };
  const emberStyle: SpriteStyle = { shape: GLOW, color: VERMILION.main, intensity: 0, clipWater: false };

  return {
    reflects: true,
    init(context) {
      gl = context;
      const lines = memorial();
      frameSet = createStitchSet(gl, lines.filter((l) => l.kind === 'edge').map(sewSpan));
      braceSet = createStitchSet(gl, lines.filter((l) => l.kind === 'face').map(sewSpan));
      platformSet = createStitchSet(gl, lines.filter((l) => l.kind === 'plinth').map(sewSpan));
      const rnd = mulberry32(1971);
      halo = createSprites(gl, [
        [0, 0.09, 0, 0.3, 0.2, 39.7, 0], [0, 0.34, 0, 0.17, 0.24, 40.2, 0], [0, 0.65, 0, 0.09, 0.3, 40.7, 0],
      ]);
      one = createSprites(gl, [[0, 0, 0, 1, 1, 0, 0]]);
      rocket = createProgram(gl, ROCKET_VERT, ROCKET_FRAG, 'loose threads');
      const data = new Float32Array(ROCKETS * 8);
      for (let i = 0; i < ROCKETS; i++) {
        const y = 0.95 - (i / ROCKETS) * 0.82; // the top lets go first
        const side = i % 2 ? 1 : -1;
        const reach = spread(y * 0.96);
        data.set([side * reach, y, rnd() * 0.02, 46.3 + (i / ROCKETS) * 0.65,
          side * (0.12 + rnd() * 0.55), 0.35 + rnd() * 0.5, 0.25 + rnd() * 0.35, rnd()], i * 8);
      }
      vao = gl.createVertexArray();
      buf = gl.createBuffer();
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
      for (let loc = 0; loc < 2; loc++) {
        gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(loc, 4, gl.FLOAT, false, 32, loc * 16);
        gl.vertexAttribDivisor(loc, TRAIL);
      }
      gl.bindVertexArray(null);
    },
    draw(frame) {
      const t = frame.t;
      const level = frame.levels.tower * frame.levels.scenery;
      if (level <= 0 || t < 39.45 || t > 48.2) return;
      const portrait = frame.viewport.portrait;
      const h = towerHeight(portrait);
      const wl = frame.waterline;
      mat4.fromTranslation(model, vec3.set(move, 0, wl, 0));
      mat4.scale(model, model, vec3.set(scale, h, h, h));

      // the needle catches an ember, then carries it up as it sews
      if (t < 41.6) {
        const u = clamp((t - 39.5) / 1.95);
        emberStyle.x = Math.sin(u * 17) * h * 0.1 * (1 - u);
        emberStyle.y = wl + h * u + 0.4;
        emberStyle.z = h * 0.19 * (1 - u);
        emberStyle.size = 2.6 - 1.4 * smoothstep(39.5, 39.9, t);
        emberStyle.intensity = 2.4 * level * (1 - smoothstep(41.3, 41.6, t));
        emberStyle.color = t < 39.8 ? VERMILION.main : MARIGOLD.hot;
        one.draw(frame, emberStyle);
      }

      const gone = smoothstep(46.3, 47.3, t);
      haloStyle.scaleX = haloStyle.scaleY = h;
      haloStyle.size = h;
      haloStyle.y = wl;
      haloStyle.intensity = 0.05 * level * (1 - gone);
      halo.draw(frame, haloStyle);

      frameStyle.model = braceStyle.model = platformStyle.model = model;
      frameStyle.stitch = 1.05 / h;
      braceStyle.stitch = 1.4 / h;
      platformStyle.stitch = 0.8 / h;
      frameSet.draw(frame, light(frameStyle, RICE.main, frame, 0.6 * level, 0.2));
      braceSet.draw(frame, light(braceStyle, RICE.main, frame, 0.34 * level, 0.2));
      platformSet.draw(frame, light(platformStyle, MARIGOLD.main, frame, 0.5 * level, 0.1));

      if (t > 46.3) {
        rocket.use();
        gl.uniformMatrix4fv(rocket.u('uViewProj'), false, frame.camera.viewProj);
        gl.uniformMatrix4fv(rocket.u('uModel'), false, model);
        gl.uniform2f(rocket.u('uResolution'), frame.viewport.width, frame.viewport.height);
        gl.uniform1f(rocket.u('uT'), t);
        gl.uniform1f(rocket.u('uPx'), frame.viewport.pxScale);
        gl.uniform1f(rocket.u('uHeight'), h);
        gl.uniform3f(rocket.u('uColor'), MARIGOLD.main[0], MARIGOLD.main[1], MARIGOLD.main[2]);
        gl.bindVertexArray(vao);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, ROCKETS * TRAIL);
        gl.bindVertexArray(null);
      }
    },
    dispose() {
      frameSet.dispose(); braceSet.dispose(); platformSet.dispose();
      halo.dispose(); one.dispose();
      rocket.dispose();
      gl.deleteBuffer(buf);
      gl.deleteVertexArray(vao);
    },
  };
}
