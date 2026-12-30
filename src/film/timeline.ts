// Scenes, camera keyframes, exposure keyframes. Data only.
import { sample, smoothstep, track } from '../core/ease';
import type { Levels } from '../core/contracts';

export interface Scene { id: number; name: string; start: number; end: number }

export const SCENES: readonly Scene[] = [
  { id: 1, name: 'The needle', start: 0, end: 6 },
  { id: 2, name: 'Sewing the city', start: 6, end: 14 },
  { id: 3, name: 'Twelve lanterns', start: 14, end: 20 },
  { id: 4, name: 'Ten stitches', start: 20, end: 30 },
  { id: 5, name: 'Midnight gold', start: 30, end: 35 },
  { id: 6, name: 'Alpona', start: 35, end: 39.5 },
  { id: 7, name: 'Martyrs memorial', start: 39.5, end: 47 },
  { id: 8, name: 'The garden finale', start: 47, end: 52 },
  { id: 9, name: 'The quilt', start: 52, end: 60 },
];

const DIST = track([
  [0, 0.55], [6, 0.6], [14, 1.0], [20, 0.95], [29.5, 0.9], [31, 1.12], [35, 1.05],
  [39.5, 1.0], [41.5, 0.98], [46.2, 1.02], [47, 1.08], [52, 1.1], [56, 1.1], [60, 1.1],
]);
const LOOK_Y = track([
  [0, -22], [6, -20], [14, -6], [20, 14], [29.5, 14], [31, 4], [35, 4],
  [39.5, 4], [41.5, 1], [46.2, 2], [47, 2], [52, 2], [56, 4], [60, 4],
]);
const YAW = track([[41.5, 0], [46.2, (12 * Math.PI) / 180], [47, (12 * Math.PI) / 180], [52, 0]]);

export const cameraDistance = (t: number): number => sample(DIST, t);
export const cameraYaw = (t: number): number => sample(YAW, t);
/** landscape value; includes the 0.15-unit settle at midnight */
export const cameraLookY = (t: number): number => {
  const s = t - 30;
  return sample(LOOK_Y, t) + (s > 0 && s < 1.5 ? 0.15 * Math.sin(s * 14) * Math.exp(-s * 4) : 0);
};

const EXPOSURE = track([
  [0, 1], [29.2, 1], [29.9, 0.75], [30.05, 1.05], [33, 1], [47, 1], [49, 0.92], [52, 1], [60, 1],
]);
export const exposure = (t: number): number => sample(EXPOSURE, t);

// all light fades out at 29.3 and returns with the break
const SCENERY = track([[0, 1], [29.0, 1], [29.6, 0.18], [30.0, 0.18], [30.5, 1], [52, 1], [53, 0], [60, 0]]);
const DHAKA = track([[0, 1], [39.2, 1], [40.4, 0.12], [46.4, 0.12], [47.2, 1], [49, 0.65], [60, 0.65]]);
const TOWER = track([[39.4, 0], [39.5, 1], [47.2, 1], [47.6, 0]]);
const FIREWORKS = track([[0, 1], [52, 1], [53, 0], [60, 0]]);

/** 0..1: the expressway backdrop of the finale; the stitched riverbank steps aside for it */
export const roadLevel = (t: number): number => smoothstep(47.0, 47.6, t) * (1 - smoothstep(51.9, 52.8, t));

export function levels(t: number, out: Levels): void {
  out.scenery = sample(SCENERY, t) * (1 - roadLevel(t));
  out.dhaka = sample(DHAKA, t);
  out.tower = sample(TOWER, t);
  // after the end the viewer's own fireworks are full strength
  out.fireworks = t > 60 ? 1 : sample(FIREWORKS, t);
}
