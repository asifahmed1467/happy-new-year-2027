import type { CometCue, Score, ShellCue } from '../core/contracts';

/** The synthesised score. Built by the sound designer in Stage 2. */
export function createScore(_shells: readonly ShellCue[], _comets: readonly CometCue[]): Score {
  return {
    unlock: async () => {},
    play() {},
    pause() {},
    setMuted() {},
    filmTime: () => null,
    tap() {},
    renderOffline: (sampleRate) => new OfflineAudioContext(2, sampleRate * 60, sampleRate).startRendering(),
  };
}
