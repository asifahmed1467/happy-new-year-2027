// /?gallery=1: every preset at ages 0.2, 0.8, 1.6 and 3.0 s. One row per preset, one column per age.
import { mat4, vec3 } from 'gl-matrix';
import type { Frame, PresetName, ShellCue, ThreadName } from '../core/contracts';
import { TIERS } from '../core/quality';
import { FOV } from '../film/layout';
import { createContext } from '../gl/context';
import { bindTarget, createTarget } from '../gl/targets';
import { createBloom } from '../post/bloom';
import { createComposite } from '../post/composite';
import { createFireworks } from './index';

const AGES = [0.2, 0.8, 1.6, 3.0];
const CELL_W = 480;
const CELL_H = 400;
const SHOWN: readonly [PresetName, ThreadName][] = [
  ['willowHero', 'marigold'], ['willowSide', 'silver'], ['alponaBig', 'rice'], ['alponaSmall', 'vermilion'],
  ['peony', 'pink'], ['pistil', 'marigold'], ['palm', 'green'], ['ringed', 'green'],
  ['crossette', 'teal'], ['jonaki', 'silver'], ['wordBurst', 'marigold'], ['count', 'vermilion'],
  ['curtain', 'marigold'],
];

export function runGallery(canvas: HTMLCanvasElement): void {
  const info = createContext(canvas, true);
  if (!info) return;
  const { gl, hdr } = info;
  const width = CELL_W * AGES.length;
  const height = CELL_H * SHOWN.length;
  canvas.width = width;
  canvas.height = height;
  document.documentElement.style.overflow = 'auto';
  document.body.style.overflow = 'auto';
  canvas.style.cssText = `position:absolute;left:0;top:0;width:${width}px;height:${height}px`;

  // 100 s apart: at any time only one of them is alive
  const cues: ShellCue[] = SHOWN.map(([preset, thread], i): ShellCue =>
    ({ t: 100 * (i + 1), preset, thread, x: 0, y: 0, seed: 1000 + i * 37, rocket: false }));
  const fireworks = createFireworks(cues, []);
  fireworks.smoke.init(gl);
  fireworks.fireworks.init(gl);

  const viewProj = mat4.create();
  const view = mat4.create();
  const eye = vec3.fromValues(0, -4, 90);
  const target = vec3.fromValues(0, -4, 0);
  mat4.perspective(viewProj, FOV, CELL_W / CELL_H, 1, 2000);
  mat4.lookAt(view, eye, target, [0, 1, 0]);
  mat4.multiply(viewProj, viewProj, view);

  const frame: Frame = {
    t: 0,
    camera: { eye: eye as Float32Array, target: target as Float32Array, viewProj, distance: 90 },
    viewport: { width: CELL_W, height: CELL_H, portrait: false, pxScale: 0.42 },
    worldLight: { color: new Float32Array(3) },
    pass: 'main',
    quality: TIERS[0],
    levels: { scenery: 1, dhaka: 1, tower: 0, fireworks: 1 },
    waterline: -1000,
    reflection: null,
    reducedMotion: false,
    taps: fireworks.tapShells,
  };

  const scene = createTarget(gl, hdr, width, height);
  const lit = createTarget(gl, hdr, width, height);
  const bloom = createBloom(gl, hdr);
  const composite = createComposite(gl);
  bindTarget(gl, scene, width, height);
  gl.clearColor(0.0015, 0.0022, 0.008, 1);
  gl.clear(gl.COLOR_BUFFER_BIT);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE);
  SHOWN.forEach(([name], row) => {
    AGES.forEach((age, column) => {
      const y = height - (row + 1) * CELL_H;
      gl.viewport(column * CELL_W, y, CELL_W, CELL_H);
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(column * CELL_W, y, CELL_W, CELL_H);
      frame.t = cues[row].t + age;
      fireworks.smoke.draw(frame);
      fireworks.fireworks.draw(frame);
      gl.disable(gl.SCISSOR_TEST);

      const label = document.createElement('div');
      label.textContent = `${name}  ${age.toFixed(1)} s`;
      label.style.cssText =
        `position:absolute;left:${column * CELL_W + 8}px;top:${row * CELL_H + 6}px;font:14px monospace;color:#c9d6ee;z-index:2`;
      document.body.append(label);
    });
  });
  bloom.apply(scene, lit, 6);
  composite.apply(lit, width, height, 1, 0);
  window.__ready = true;
}
