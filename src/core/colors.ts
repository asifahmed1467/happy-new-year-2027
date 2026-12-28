import type { ThreadName } from './contracts';

export type Rgb = readonly [number, number, number];

const channel = (c: number): number => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));

/** sRGB hex -> LINEAR rgb. Every colour is converted before it reaches a shader. */
export function linear(hex: string): Rgb {
  const n = parseInt(hex.slice(1), 16);
  return [channel(((n >> 16) & 255) / 255), channel(((n >> 8) & 255) / 255), channel((n & 255) / 255)];
}

export interface Thread { readonly hot: Rgb; readonly main: Rgb; readonly ember: Rgb }

const thread = (hot: string, main: string, ember: string): Thread =>
  ({ hot: linear(hot), main: linear(main), ember: linear(ember) });

export const THREADS: Record<ThreadName, Thread> = {
  marigold: thread('#FFF6E0', '#F2B33D', '#B8431F'),
  vermilion: thread('#FFE9DC', '#E2452B', '#7A1A12'),
  rice: thread('#FFFFFF', '#F6EBD3', '#E2452B'),
  pink: thread('#FFE6F1', '#E23B7A', '#7A1746'),
  green: thread('#E8FFF1', '#35B26B', '#0E5A3A'),
  teal: thread('#E4FFFB', '#2FC4B2', '#0F5E5A'),
  silver: thread('#FFFFFF', '#C9D6EE', '#4A5E8C'),
};

export const NIGHT = {
  top: linear('#04050F'),
  low: linear('#0B1026'),
  cloth: linear('#121A3A'),
  clothFold: linear('#1C2750'),
  water: linear('#060A1A'),
};
