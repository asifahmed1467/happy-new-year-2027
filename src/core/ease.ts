export const clamp = (x: number, a = 0, b = 1): number => (x < a ? a : x > b ? b : x);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const smoothstep = (a: number, b: number, x: number): number => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
export const easeInOut = (t: number): number => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
export const easeOut = (t: number): number => 1 - Math.pow(1 - clamp(t), 3);

export interface Track {
  readonly t: Float64Array;
  readonly v: Float64Array;
  readonly m: Float64Array;
}

/** Monotone cubic keyframe track: continuous velocity, no overshoot. */
export function track(keys: readonly (readonly [number, number])[]): Track {
  const n = keys.length;
  const t = new Float64Array(n);
  const v = new Float64Array(n);
  const m = new Float64Array(n);
  const d = new Float64Array(n);
  keys.forEach(([kt, kv], i) => { t[i] = kt; v[i] = kv; });
  for (let i = 0; i < n - 1; i++) d[i] = (v[i + 1] - v[i]) / (t[i + 1] - t[i]);
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2;
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) { m[i] = 0; m[i + 1] = 0; continue; }
    const a = m[i] / d[i];
    const b = m[i + 1] / d[i];
    const s = a * a + b * b;
    if (s > 9) { const k = 3 / Math.sqrt(s); m[i] = k * a * d[i]; m[i + 1] = k * b * d[i]; }
  }
  return { t, v, m };
}

export function sample(k: Track, x: number): number {
  const { t, v, m } = k;
  const n = t.length;
  if (x <= t[0]) return v[0];
  if (x >= t[n - 1]) return v[n - 1];
  let i = 0;
  while (x > t[i + 1]) i++;
  const h = t[i + 1] - t[i];
  const u = (x - t[i]) / h;
  const u2 = u * u;
  const u3 = u2 * u;
  return (
    (2 * u3 - 3 * u2 + 1) * v[i] + (u3 - 2 * u2 + u) * h * m[i] +
    (-2 * u3 + 3 * u2) * v[i + 1] + (u3 - u2) * h * m[i + 1]
  );
}
