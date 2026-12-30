// Shared types. Only the director edits this file.
import type { mat4 } from 'gl-matrix';

export const DURATION = 60;
export const MIDNIGHT_T = 30;

export type ThreadName = 'marigold' | 'vermilion' | 'rice' | 'pink' | 'green' | 'teal' | 'silver';

export type PresetName =
  | 'willowHero' | 'willowSide' | 'alponaBig' | 'alponaSmall' | 'peony' | 'pistil'
  | 'palm' | 'ringed' | 'crossette' | 'jonaki' | 'wordBurst' | 'count' | 'curtain';

/** One firework in the sky. `t` is the BREAK time in seconds; the rocket launches 1.6 s earlier. */
export interface ShellCue {
  t: number;
  preset: PresetName;
  thread: ThreadName;
  x: number; // landscape world units
  y: number;
  seed: number;
  /** false: no rocket (e.g. a pistil that shares its partner's rocket) */
  rocket?: boolean;
  /** film time by which this shell has faded out completely (clears the sky for the next scene) */
  fadeBy?: number;
  /** size factor that keeps the shell inside a landscape / portrait frame (1 when omitted) */
  fit?: number;
  fitPortrait?: number;
}

/** One comet fan, launched from a boat. `t` is the launch time. */
export interface CometCue {
  t: number;
  boat: number; // 0..2
  thread: ThreadName;
  seed: number;
}

export interface Viewport {
  width: number; // drawing-buffer pixels of the current target
  height: number;
  portrait: boolean;
  /** pixel widths in this film are given "at 2160p"; multiply by this */
  pxScale: number;
}

export interface CameraState {
  eye: Float32Array; // vec3
  target: Float32Array; // vec3
  /** world -> clip for the current pass (already mirrored during the reflection pass) */
  viewProj: mat4;
  distance: number;
}

export interface WorldLight {
  /** LINEAR rgb: the summed light of all live shells, roughly 0..2 */
  color: Float32Array;
}

export interface Quality {
  name: 'ultra' | 'high' | 'medium' | 'low';
  longestSide: number;
  stars: number; // 0..1
  reflectionScale: number;
  bloomLevels: number;
}

export interface Levels {
  scenery: number; // 0..1 multiplier for skyline, boats, lanterns, sky stars
  dhaka: number; // extra multiplier for the Dhaka skyline (0.12 during the tower scene)
  tower: number; // 0..1: the tower of light scene is present
  fireworks: number; // 0..1 multiplier for shells (fades at 52-53)
}

export interface TapShell {
  /** film time of the break; negative = unused slot */
  t: number;
  x: number;
  y: number;
  preset: PresetName;
  thread: ThreadName;
}

export interface Frame {
  t: number;
  camera: CameraState;
  viewport: Viewport;
  worldLight: WorldLight;
  pass: 'main' | 'reflection';
  quality: Quality;
  levels: Levels;
  /** world y of the river surface: -24 landscape, -44 portrait */
  waterline: number;
  /** half-resolution HDR render of the mirrored world; valid while drawing the river in the main pass */
  reflection: WebGLTexture | null;
  reducedMotion: boolean;
  /** shells the viewer taps after the film ends */
  taps: readonly TapShell[];
}

/**
 * A drawable layer. Layers draw into an HDR (linear) target that is already bound, with the viewport set.
 * On entry: blending ON with gl.ONE, gl.ONE, depth test OFF. A layer that changes blend state must restore it.
 * draw() must be a pure function of frame.t and must not allocate.
 */
export interface Layer {
  /** also drawn in the mirrored reflection pass */
  readonly reflects: boolean;
  init(gl: WebGL2RenderingContext): void; // create ALL GPU resources here (also re-run after context loss)
  draw(frame: Frame): void;
  dispose(): void;
}

/** The layers, in draw order. */
export interface FilmLayers {
  sky: Layer; // scenery: opaque gradient, cross-stitch stars, weave
  backdrop: Layer; // scenery: the finale's cross-stitched photograph
  farTowers: Layer; // scenery
  smoke: Layer; // fireworks
  fireworks: Layer; // fireworks: rockets, stars, flashes, comet fans, tap shells
  skyline: Layer; // scenery
  tower: Layer; // scenery: the National Martyrs' Memorial
  river: Layer; // scenery: covers the area below the waterline, samples frame.reflection
  boats: Layer; // scenery
  lanterns: Layer; // scenery
  lettering: Layer; // lettering: numerals, 2026, embers -> 2027, HAPPY NEW YEAR
}

export const LAYER_ORDER: readonly (keyof FilmLayers)[] = [
  'sky', 'backdrop', 'farTowers', 'smoke', 'fireworks', 'skyline', 'tower', 'river', 'boats', 'lanterns', 'lettering',
];

/** The quilt pass (textile): reads the HDR film frame (bloom already added) and writes the cloth picture. */
export interface QuiltPass {
  init(gl: WebGL2RenderingContext): void;
  /** Called only when t > 56. `source` is linear HDR; draw a full-screen result into the bound framebuffer. */
  draw(frame: Frame, source: WebGLTexture): void;
  dispose(): void;
}

// ---------------------------------------------------------------------------------- audio and interface

export interface Score {
  /** call from a user gesture */
  unlock(): Promise<void>;
  /** start (or restart) sound so that it matches film time `fromT` */
  play(fromT: number): void;
  pause(): void;
  setMuted(muted: boolean): void;
  /** film time according to the audio clock, or null when sound is not running */
  filmTime(): number | null;
  /** an extra thump/crackle for a tapped shell, panned by x (-52..52) */
  tap(x: number): void;
  /** the whole 60 s score for export */
  renderOffline(sampleRate: number): Promise<AudioBuffer>;
}

export type FilmState = 'waiting' | 'playing' | 'paused' | 'ended';

/** What the interface may ask of the app. Implemented by main.ts. */
export interface AppApi {
  readonly canvas: HTMLCanvasElement;
  state(): FilmState;
  /** current film time; runs past 60 after the end */
  now(): number;
  /** start from `fromT` (call from a user gesture so audio unlocks) */
  start(fromT: number): void;
  /** Midnight mode: unlock audio now, start by itself when Dhaka time reaches film time 0 */
  arm(): void;
  play(): void;
  pause(): void;
  replay(): void;
  setMuted(muted: boolean): void;
  isMuted(): boolean;
  /** false until the browser lets the page make sound, which may need a first touch */
  hasSound(): boolean;
  /** launch a random shell under a point given in CSS pixels on the canvas (only after the end) */
  tap(cssX: number, cssY: number): void;
  reducedMotion: boolean;
}

export interface UiHandle {
  /** called once per animation frame with the film time and state; must not allocate */
  update(t: number, state: FilmState): void;
}
