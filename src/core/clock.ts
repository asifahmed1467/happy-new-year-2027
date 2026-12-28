// The only source of time.

export interface Clock {
  /** film time in seconds */
  time(): number;
  running(): boolean;
  play(): void;
  pause(): void;
  seek(t: number): void;
  /** gently pull towards the audio clock when they drift more than 40 ms apart */
  follow(audioT: number | null): void;
}

export function createClock(): Clock {
  let base = 0;
  let origin = 0;
  let isRunning = false;
  const time = (): number => (isRunning ? base + (performance.now() - origin) / 1000 : base);
  return {
    time,
    running: () => isRunning,
    play() {
      if (isRunning) return;
      origin = performance.now();
      isRunning = true;
    },
    pause() {
      base = time();
      isRunning = false;
    },
    seek(t) {
      base = t;
      origin = performance.now();
    },
    follow(audioT) {
      if (audioT === null || !isRunning) return;
      const diff = audioT - time();
      if (Math.abs(diff) > 0.04) base += diff * 0.05;
    },
  };
}

/** wall-clock milliseconds, for Midnight mode */
export const wallNow = (): number => Date.now();

/** high-resolution milliseconds, for measuring frame cost only */
export const perfNow = (): number => performance.now();
