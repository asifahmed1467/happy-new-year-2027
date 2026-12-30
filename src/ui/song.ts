// The song, streamed by Spotify's official player. Nothing is copied into this site.
// The player stays visible and follows the film: play, pause, seek and mute.
// Spotify decides how much each listener hears: the whole song when signed in, otherwise a short preview.

interface Controller {
  play(): void;
  pause(): void;
  resume(): void;
  seek(seconds: number): void;
}
interface SpotifyApi {
  createController(
    element: HTMLElement,
    options: { uri: string; width: number | string; height: number },
    ready: (controller: Controller) => void,
  ): void;
}

declare global {
  interface Window { onSpotifyIframeApiReady?: (api: SpotifyApi) => void }
}

export interface Song {
  play(fromT: number): void;
  pause(): void;
  setMuted(muted: boolean): void;
}

export function createSong(trackId: string): Song {
  const box = document.createElement('div');
  box.className = 'song';
  const slot = document.createElement('div');
  box.append(slot);
  document.body.append(box);

  let player: Controller | null = null;
  let playing = false;
  let muted = false;
  let started = false;

  const start = (fromT: number): void => {
    if (!player) return;
    if (!started || fromT < 0.5) player.play();
    else player.resume();
    if (fromT >= 0.5) player.seek(fromT);
    started = true;
  };

  window.onSpotifyIframeApiReady = (api) => {
    api.createController(slot, { uri: `spotify:track:${trackId}`, width: '100%', height: 80 }, (controller) => {
      player = controller;
      if (playing && !muted) start(0);
    });
  };
  const script = document.createElement('script');
  script.src = 'https://open.spotify.com/embed/iframe-api/v1';
  script.async = true;
  document.body.append(script);

  let at = 0;
  return {
    play(fromT) {
      at = Math.max(0, fromT);
      playing = true;
      box.classList.add('on');
      if (!muted) start(at);
    },
    pause() {
      playing = false;
      player?.pause();
    },
    // the player has no mute, so muting holds the song
    setMuted(m) {
      muted = m;
      if (m) player?.pause();
      else if (playing && started) player?.resume();
      else if (playing) start(at);
    },
  };
}
