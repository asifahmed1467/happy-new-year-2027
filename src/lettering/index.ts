// Stitched numerals, 2026, the embers gathering into 2027, and HAPPY NEW YEAR.
import { mat4 } from 'gl-matrix';
import type { Frame, Layer } from '../core/contracts';
import { THREADS } from '../core/colors';
import { smoothstep } from '../core/ease';
import { FOV } from '../film/layout';
import { createStitchSet, type StitchSet, type StitchStyle } from '../gl/stitch';
import { createEmbers, type Embers } from './embers';
import { block, stitched } from './text';

const TAN = Math.tan(FOV / 2);

/** Stitched numerals, 2026, the embers gathering into 2027, and HAPPY NEW YEAR. */
export function createLettering(): Layer {
  let year: StitchSet;
  let numerals: StitchSet[] = [];
  let outlines: StitchSet[] = []; // finer threads either side of each numeral, on their own stitch rhythm
  let numeralWidths: number[] = [];
  let headline: StitchSet[] = []; // landscape, portrait
  let embers: Embers;

  const model = mat4.create();
  const style = (name: 'marigold' | 'vermilion' | 'rice'): StitchStyle => ({
    color: THREADS[name].main, hot: THREADS[name].hot, intensity: 1, width: 10, stitch: 1, model, clipWater: false,
  });
  const gold = style('marigold');
  const red = style('vermilion');
  const rice = style('rice');

  /** draw a set given in glyph units: centred at world (x, y), `s` world units per glyph unit */
  function put(
    frame: Frame, set: StitchSet, st: StitchStyle, x: number, y: number, s: number,
    intensity: number, width: number, stitch: number, flipY = 1,
  ): void {
    model[0] = s; model[5] = s * flipY; model[10] = s; model[12] = x; model[13] = y;
    st.intensity = intensity;
    st.width = width;
    st.stitch = stitch / s; // the dash period is measured in object units
    set.draw(frame, st);
  }

  return {
    reflects: false,
    init(gl) {
      const two = block('2026');
      year = createStitchSet(gl, stitched(two.strokes, [3.15, 4.85], [12, 13.45]));
      numerals = [];
      outlines = [];
      numeralWidths = [];
      for (let i = 0; i < 10; i++) {
        const b = block(String(10 - i));
        const t = 20 + i;
        const sew: [number, number] = [t, t + 0.26];
        const unpick: [number, number] | undefined = i < 9 ? [t + 0.76, t + 0.995] : undefined;
        numerals.push(createStitchSet(gl, stitched(b.strokes, sew, unpick)));
        outlines.push(createStitchSet(gl, stitched(b.strokes, sew, unpick, [8, -8], 0.7)));
        numeralWidths.push(b.width);
      }
      headline = [
        createStitchSet(gl, stitched(block('HAPPY NEW YEAR').strokes, [55.2, 56.4])),
        createStitchSet(gl, stitched(
          [...block('HAPPY', 105).strokes, ...block('NEW YEAR', -105).strokes], [55.2, 56.4],
        )),
      ];
      embers = createEmbers(gl);
    },
    draw(frame) {
      const t = frame.t;
      const portrait = frame.viewport.portrait;
      const halfH = TAN * frame.camera.distance;
      const halfW = halfH * (frame.viewport.width / frame.viewport.height);
      const lookY = frame.camera.target[1];

      // the old year, floating over the water where the needle touched it
      if (t > 3.1 && t < 13.5) {
        const s = (portrait ? 10 : 7) / 140;
        // it drifts up clear of the roofs and the dome while the city is sewn beneath it
        const rise = (portrait ? 48 : 36) * smoothstep(5.8, 11.8, t);
        const bob = frame.reducedMotion ? 0 : 0.35 * Math.sin(t * 1.6);
        const up = 3 + s * 70 + rise + bob;
        put(frame, year, gold, 0, frame.waterline + up, s, 1, 10, 1.0);
        // and its trembling twin in the water
        const sway = frame.reducedMotion ? 0 : 0.25 * Math.sin(t * 2.3);
        const twin = 0.07 * (1 - smoothstep(5.5, 7.5, t));
        put(frame, year, gold, sway, frame.waterline - up * 0.55, s, twin, 12, 0.6, -0.55);
      }

      // ten stitches
      if (t >= 20 && t < 29.62) {
        const i = Math.min(9, Math.floor(t - 20));
        const height = Math.min(halfH * 2 * 0.42, (halfW * 2 * 0.66 * 140) / numeralWidths[i]);
        const s = height / 140;
        const fade = 1 - smoothstep(29.3, 29.6, t);
        const breathe = frame.reducedMotion ? 1 : 1 + 0.035 * (t - 20 - i);
        const st = i % 2 ? red : gold;
        const glow = (i % 2 ? 1.25 : 1) * fade;
        put(frame, numerals[i], st, 0, lookY, s * breathe, glow, 17, 2.1);
        put(frame, outlines[i], st, 0, lookY, s * breathe, glow, 6, 1.15);
      }

      if (t > 52) {
        // screen-anchored, so the camera's small tilt does not move the words
        const width = portrait ? halfW * 2 * 0.78 : Math.min(halfW * 2 * 0.56, (halfH * 2 * 0.33 * embers.width) / 140);
        const s = width / embers.width;
        embers.draw(frame, 0, lookY + halfH * 0.3, s);
        if (t > 55.2) {
          const h = s * 140 * 0.28;
          const y = lookY + halfH * (portrait ? 0.005 : -0.17);
          put(frame, headline[portrait ? 1 : 0], rice, 0, y, h / 140, 0.85, 10, h * (portrait ? 0.21 : 0.16));
        }
      }
    },
    dispose() {
      year.dispose();
      for (const n of numerals) n.dispose();
      for (const n of outlines) n.dispose();
      for (const h of headline) h.dispose();
      embers.dispose();
    },
  };
}
