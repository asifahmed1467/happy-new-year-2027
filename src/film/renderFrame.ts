// renderFrame(t): draws the whole frame for time t. A pure function of t (plus canvas size and quality).
import { mat4, vec3 } from 'gl-matrix';
import {
  LAYER_ORDER, type FilmLayers, type Frame, type QuiltPass, type Quality, type ShellCue, type TapShell,
} from '../core/contracts';
import { computeWorldLight } from '../fireworks';
import { bindTarget, createTarget, type Target } from '../gl/targets';
import { createBloom, type Bloom } from '../post/bloom';
import { createComposite, type Composite } from '../post/composite';
import { BASE_DISTANCE, FOV, placeY, waterline } from './layout';
import { cameraDistance, cameraLookY, cameraYaw, exposure, levels } from './timeline';

export interface Renderer {
  /** create every GPU resource (also after context loss) */
  init(): void;
  renderFrame(t: number): void;
  setQuality(q: Quality): void;
  readonly frame: Frame;
  dispose(): void;
}

export interface RendererOptions {
  gl: WebGL2RenderingContext;
  hdr: boolean;
  layers: FilmLayers;
  quilt: QuiltPass;
  shells: readonly ShellCue[];
  taps: readonly TapShell[];
  quality: Quality;
  reducedMotion: boolean;
}

export function createRenderer(o: RendererOptions): Renderer {
  const { gl, hdr, layers, quilt } = o;
  const layerList = LAYER_ORDER.map((name) => layers[name]);
  let scene: Target;
  let mirror: Target;
  let lit: Target;
  let cloth: Target;
  let bloom: Bloom;
  let composite: Composite;

  const eye = vec3.create();
  const target = vec3.create();
  const up = vec3.fromValues(0, 1, 0);
  const proj = mat4.create();
  const view = mat4.create();
  const viewProj = mat4.create();
  const mirrorViewProj = mat4.create();
  const mirrorMatrix = mat4.create();
  const offset = vec3.create();
  const flip = vec3.fromValues(1, -1, 1);
  const worldLight = new Float32Array(3);
  const black = [0, 0, 0, 1] as const;

  const frame: Frame = {
    t: 0,
    camera: { eye: eye as Float32Array, target: target as Float32Array, viewProj, distance: 90 },
    viewport: { width: 1, height: 1, portrait: false, pxScale: 1 },
    worldLight: { color: worldLight },
    pass: 'main',
    quality: o.quality,
    levels: { scenery: 1, dhaka: 1, tower: 0, fireworks: 1 },
    waterline: -24,
    reflection: null,
    reducedMotion: o.reducedMotion,
    taps: o.taps,
  };

  function setCamera(t: number, width: number, height: number): void {
    const portrait = frame.viewport.portrait;
    // reduced motion: one fixed, wide view
    const ct = frame.reducedMotion ? 52 : t;
    const dist = cameraDistance(ct) * (portrait ? BASE_DISTANCE.portrait : BASE_DISTANCE.landscape);
    const lookY = placeY(cameraLookY(ct), portrait);
    const yaw = cameraYaw(ct);
    vec3.set(target, 0, lookY, 0);
    vec3.set(eye, Math.sin(yaw) * dist, lookY, Math.cos(yaw) * dist);
    mat4.perspective(proj, FOV, width / height, 1, 2000);
    mat4.lookAt(view, eye, target, up);
    mat4.multiply(viewProj, proj, view);
    // mirror at the waterline: y -> 2 wl - y
    vec3.set(offset, 0, 2 * frame.waterline, 0);
    mat4.fromTranslation(mirrorMatrix, offset);
    mat4.scale(mirrorMatrix, mirrorMatrix, flip);
    mat4.multiply(mirrorViewProj, viewProj, mirrorMatrix);
    frame.camera.distance = dist;
  }

  function clear(t: Target): void {
    bindTarget(gl, t, t.width, t.height);
    gl.clearColor(black[0], black[1], black[2], black[3]);
    gl.clear(gl.COLOR_BUFFER_BIT);
  }

  function prepareState(): void {
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
  }

  return {
    frame,
    init() {
      scene = createTarget(gl, hdr);
      mirror = createTarget(gl, hdr);
      lit = createTarget(gl, hdr);
      cloth = createTarget(gl, hdr);
      bloom = createBloom(gl, hdr);
      composite = createComposite(gl);
      prepareState();
      for (let i = 0; i < layerList.length; i++) layerList[i].init(gl);
      quilt.init(gl);
    },
    setQuality(q) {
      frame.quality = q;
    },
    renderFrame(t) {
      const width = gl.drawingBufferWidth;
      const height = gl.drawingBufferHeight;
      const vp = frame.viewport;
      vp.portrait = height > width;
      frame.t = t;
      frame.waterline = waterline(vp.portrait);
      levels(t, frame.levels);
      if (!hdr) frame.levels.fireworks *= 0.55;
      computeWorldLight(t, o.shells, worldLight);
      setCamera(t, width, height);

      const scale = frame.quality.reflectionScale;
      scene.resize(width, height);
      lit.resize(width, height);
      mirror.resize(width * scale, height * scale);

      // 1. reflection
      prepareState();
      frame.pass = 'reflection';
      frame.reflection = null;
      frame.camera.viewProj = mirrorViewProj;
      vp.width = mirror.width;
      vp.height = mirror.height;
      vp.pxScale = Math.min(mirror.width, mirror.height) / 2160;
      clear(mirror);
      for (let i = 0; i < layerList.length; i++) {
        if (!layerList[i].reflects) continue;
        layerList[i].draw(frame);
      }

      // 2. main scene
      frame.pass = 'main';
      frame.reflection = mirror.tex;
      frame.camera.viewProj = viewProj;
      vp.width = width;
      vp.height = height;
      vp.pxScale = Math.min(width, height) / 2160;
      clear(scene);
      for (let i = 0; i < layerList.length; i++) layerList[i].draw(frame);
      gl.bindVertexArray(null);

      // 3. bloom
      bloom.apply(scene, lit, frame.quality.bloomLevels);

      // 4. quilt
      let out = lit;
      if (t > 56 && t <= 1e6) {
        cloth.resize(width, height);
        bindTarget(gl, cloth, width, height);
        gl.disable(gl.BLEND);
        quilt.draw(frame, lit.tex);
        out = cloth;
      }

      // 5. final
      composite.apply(out, width, height, exposure(t) * (hdr ? 1 : 1.8), t);
    },
    dispose() {
      for (let i = 0; i < layerList.length; i++) layerList[i].dispose();
      quilt.dispose();
      scene.dispose();
      mirror.dispose();
      lit.dispose();
      cloth.dispose();
      bloom.dispose();
      composite.dispose();
    },
  };
}
