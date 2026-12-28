# Stitched in Light: Happy New Year 2027

A 60-second New Year fireworks film that runs live in the browser. The night sky is a nakshi kantha, and every line of light is a running stitch. Midnight lands at exactly 30.0 s.

**Live:** https://happy-new-year-2027-red.vercel.app

Live resolution depends on the viewer's screen and graphics chip. The exported video is always real 4K at 60 fps.

## Run

Needs Node.js 22 or newer.

```
npm install
npm run dev        # then open the address it prints
npm run build      # production build in dist/
npm test
```

| Address | What it does |
|---|---|
| `/` | tap to begin, film plays from the start |
| `/?live=1` | Midnight mode: counts down, starts by itself at 23:59:30 Dhaka time |
| `/#to=Rafi&from=Asha` | adds names to the closing wish (24 characters each) |
| `/?t=31.5&paused=1` | freezes one moment |
| `/?debug=1` | time, fps, quality tier, draw calls, star count |
| `/?gallery=1` | every firework preset |

Keys during the film: `Space` play/pause, `M` mute, `F` full screen, `R` replay.

## Change names, wish, music or skyline

Edit `src/config.ts`. Names can also be set in the link, as above. The part after `#` is never sent to the server.

- `musicFile`: put a file you have the rights to in `public/`, then set `"/music.mp3"`.
- `skyline`: `"dhaka"` or `"generic"`.

The show itself is a table in `src/film/cues.ts`.

## Export the videos

ffmpeg comes with `npm install`. A real graphics card is strongly recommended.

```
npm run export -- --size=3840x2160 --fps=60 --out=out/newyear-2027-4k.mp4
npm run export -- --size=2160x3840 --fps=60 --out=out/newyear-2027-4k-vertical.mp4
npm run export -- --size=1080x1920 --fps=60 --out=out/newyear-2027-reel.mp4
```

Add `--resume` to continue an interrupted export.

## Deploy

```
npm run build
npx vercel deploy --prod --project happy-new-year-2027 --create-if-missing --yes
```

## Layout

`src/film` (timeline, cues, frame renderer), `src/fireworks`, `src/scenery`, `src/lettering`, `src/post` (bloom, quilt), `src/audio`, `src/ui`. The whole film is a pure function of time, `renderFrame(t)`.
