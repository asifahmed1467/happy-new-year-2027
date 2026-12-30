# Decisions

- Built in `HNY/` (the open workspace); the kit folder is left untouched.
- ffmpeg and ffprobe come from the `ffmpeg-static` / `ffprobe-static` dev dependencies (no system install).
- Glyph data lives in `src/core/glyphs.ts` (pure, testable); fireworks and lettering both use it.
- All non-firework lines share one stitched ribbon renderer (`src/gl/stitch.ts`) so every thread looks the same.
- Pixel widths scale by the frame's short side / 2160, so portrait lines are as thick as landscape ones.
- Young shells are held back (10% to 100% over the first 2 s) so overlapping gold does not burn to white.
- `willowHero` sits at y 11 instead of 14 so it stays inside the frame (cue sheet and camera unchanged).
- After art review, tuned within 30%: willowHero 1050 stars, v 37, k 1.05, g 6, tail 2.5, stitch 1.55; bloom 0.065; smaller, dimmer break flash.
- Willows use uneven star speeds (ragged rim). The sky undoes the tone map so it shows the exact brief colours.
- Fireworks: wordBurst speed 49 (table 44); portrait word bursts stacked, landscape x scaled 0.9; the 51.0 curtain spread x1.25 with a dimmed centre; jonaki brighter, alponas softer.
- Round 1 cue changes: the three willows at 51.0 became five `curtain` bursts (three read as three dandelions); peony + pistil moved 44.3 -> 45.9 and jonaki / crossette moved outward so nothing covers the word bursts; the 34.0 willow and 37.9 flower fade early (`fadeBy`); finale shells stay higher and further apart; count shells sit wider (x ±52). These move cue times or places by more than the table's values, on art review.
- Midnight mode starts by itself even if the page was never tapped (silently until the first tap). It follows Dhaka wall time rather than the audio clock, so after a hidden tab it catches up instead of resuming where it paused.
- Shells near the frame edge have a per-orientation size factor (`fit` in `cues.ts`), some cues sit a little further inwards, and portrait word bursts are nearer the centre.
- A background song in `public/local/` plays under `npm run dev` only. It is a commercial recording, so it is kept out of git, the deployment and the videos.
- Requested after release: the alpona bursts (35.3-37.9) became a stitched map of Bangladesh, and the word bursts became HAPPY NEW YEAR / FROM ASIF either side of the tower (src/lettering/pictures.ts). The jonaki, peony and crossette at 45-46.3 were removed so the words stay clear.
- Requested after release: the Eiffel Tower of scene 7 was replaced by the National Martyrs Memorial (src/scenery/memorialShape.ts), without the searchlight beams and glints.
- Requested after release: the finale (47-52) plays over a supplied photograph of the Purbachal expressway, drawn as cross-stitch with moving traffic (src/scenery/backdrop.ts, public/road.jpg). The photo source is unknown; the owner should confirm the right to use it.
- Requested after release: the public site streams Die With A Smile through Spotify's official player, visible on screen (src/ui/song.ts). Only the effects of the built-in score sound with it. No copy of the song is committed or deployed.
