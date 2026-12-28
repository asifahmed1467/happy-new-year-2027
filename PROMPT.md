# STITCHED IN LIGHT: Happy New Year 2027

A complete build brief for Claude Code. It is designed to run from start to live website without stopping. `START-HERE.md` explains how to launch it.

**Standing instruction from the owner:** build the whole project, use the agent team in Section 14, make reasonable decisions yourself, and deploy to Vercel production at the end. I approve creating the Vercel project `happy-new-year-2027` and publishing this site publicly. Do not pause for approval between stages.

---

## 0. Things the owner may edit

```ts
// src/config.ts
export const CONFIG = {
  to: "",                              // optional name, e.g. "Rafi". Empty = no name line
  from: "",                            // optional sender name
  headline: "HAPPY NEW YEAR",
  year: "2027",
  wishBn: "নতুন বছরের শুভেচ্ছা",
  wish: "May every loose thread find its place.",
  midnight: "2027-01-01T00:00:00+06:00", // Dhaka midnight
  musicFile: "",                       // optional "/music.mp3" the owner has rights to; empty = built-in score
  skyline: "dhaka" as "dhaka" | "generic",
};
```

A link may override the names: `#to=Rafi&from=Asha`. Read them from the URL **hash** (it is never sent to the server), limit each to 24 characters, and insert with `textContent` only, never `innerHTML`.

---

## 1. Your role and the goal

Act as a principal software architect and senior creative front-end developer who specialises in real-time WebGL.

Build a **60-second cinematic New Year fireworks film that runs live in the browser** and can also be exported as a true 4K 60 fps video.

Success means:

1. A person watching for the first time says "I have not seen this one before."
2. The fireworks look soft, bright and physically believable, never like dots on a canvas.
3. It is smooth: no stutter, no popping, no shimmer, no colour banding.
4. The exported MP4 is 3840×2160 (or 2160×3840), 60 fps, exactly 60.000 seconds.

Quality matters more than the number of features. If something has to give, cut an extra, never the look of the fireworks.

---

## 2. The idea (this is what makes it unique)

**The night sky is a nakshi kantha, the embroidered quilt of Bengal. A needle of light stitches the old year closed and the new year open.**

Every glowing line in the film is a **running stitch**: short dashes of luminous thread with small gaps. The skyline is stitched. The numbers are stitched. Each firework star leaves a stitched trail behind it, and those stitches stay fixed in the sky while the star flies on. In the last seconds the camera pulls back and we discover the whole sky was cloth.

**Do not make any of these.** They are the common version of this idea:

- ASCII, letters, words or symbols used as firework particles (one exception: the two word bursts in Scene 7, which the owner asked for)
- a fake code editor panel under the animation
- a Big Ben, a pagoda, Mount Fuji or New York style skyline
- purple-to-blue gradients, glass cards, neon cyberpunk
- confetti, champagne glasses, party emoji

**One tribute the owner loves:** Scene 7 is an Eiffel Tower of golden thread with sweeping beams, a river reflection and "happy new year" word fireworks. Give it the same care as midnight and the quilt. It appears **only** in Scene 7; Dhaka stays the home of the film.

**The one-sentence test for every decision:** *does it look like thread made of light?*

---

## 3. Colour system

Backgrounds are cloth and night. Colour comes only from thread. Use these exact values.

### Night and cloth

| Token | Hex | Use |
|---|---|---|
| `--night-top` | `#04050F` | top of sky |
| `--night-low` | `#0B1026` | horizon sky, UI background |
| `--cloth` | `#121A3A` | indigo cloth in the final reveal |
| `--cloth-fold` | `#1C2750` | lit side of folds |
| `--water` | `#060A1A` | river |

### Thread

Each thread has a hot, main and ember colour. A star goes hot → main → ember as it cools.

| Thread | Hot | Main | Ember | Used for |
|---|---|---|---|---|
| Marigold | `#FFF6E0` | `#F2B33D` | `#B8431F` | hero gold, skyline windows, 2027 |
| Vermilion | `#FFE9DC` | `#E2452B` | `#7A1A12` | alpona, countdown accents |
| Rice white | `#FFFFFF` | `#F6EBD3` | `#E2452B` | alpona outlines, headline |
| Rani pink | `#FFE6F1` | `#E23B7A` | `#7A1746` | peonies |
| Bottle green | `#E8FFF1` | `#35B26B` | `#0E5A3A` | peonies, ringed shell |
| River teal | `#E4FFFB` | `#2FC4B2` | `#0F5E5A` | pistils, crossettes |
| Moon silver | `#FFFFFF` | `#C9D6EE` | `#4A5E8C` | side willows, strobes |

Rules:

- At most **three thread colours in the sky at once**, except in Scenes 7 and 8.
- Convert every hex from sRGB to **linear** before it reaches a shader. Convert back once, in the final pass.
- Colours must stay saturated at full brightness. If a pink firework turns white, lower its intensity or its bloom.

### Type

- Family: **Anek Bangla** (variable; it has both Bangla and Latin), self-hosted from the npm package `@fontsource-variable/anek-bangla`. No CDN.
- It is used only for small DOM text: start screen, wish line, controls.
- Large words and numbers in the sky are **not** font text. They are the stitched stroke paths in Section 8.

---

## 4. Technology

| Choice | Decision |
|---|---|
| Build | Vite + TypeScript, `strict: true` |
| Rendering | **Raw WebGL2** with GLSL ES 3.00, plus `gl-matrix` for matrices |
| UI | Plain DOM and CSS. No React |
| Tests | Vitest for maths and timeline, Playwright for screenshots |
| Export | Playwright + system `ffmpeg` |
| Hosting | Vercel, as a static site from `dist/`. No backend |

Do not use three.js, a particle library, GSAP or a UI kit. The shaders below are already tested in raw WebGL2, and the film needs only a few draw calls. Install current stable versions and commit the lockfile.

```
src/
  config.ts
  main.ts                 boot, start screen, mode selection
  core/contracts.ts       shared types; only the director edits this file
  core/clock.ts           the only source of time
  core/rng.ts             seeded random
  core/ease.ts            easing, clamp, smoothstep, keyframe sampler
  core/quality.ts         quality tiers and resolution
  gl/context.ts           WebGL2 setup, capability checks, context loss
  gl/program.ts           compile, link, uniform cache, readable errors
  gl/targets.ts           HDR framebuffers and mip chain
  film/timeline.ts        scenes, camera keyframes, exposure keyframes
  film/cues.ts            every shell as data
  film/renderFrame.ts     renderFrame(t): draws the whole frame for time t
  fireworks/patterns.ts   star velocity patterns
  fireworks/shells.ts     shell presets, GPU buffers
  fireworks/shaders/      star.vert, star.frag, rocket.*, flash.*, smoke.*
  scenery/                sky, skyline, river, boats, lanterns
  lettering/glyphs.ts     stroke paths; lettering/stitchText.ts builds buffers
  post/                   bloom, quilt, composite
  audio/score.ts          synthesised music and effects
  ui/                     start screen, controls, end card
scripts/export.ts         4K video export
scripts/stills.ts         screenshots at fixed times
tests/
CLAUDE.md                 short project rules, commands and decisions
```

---

## 5. The architecture rule that makes it smooth

**The entire film is a pure function of time: `renderFrame(t)` for `t` from 0 to 60.**

- No particle is ever updated frame by frame. Its position is calculated from its birth time inside the vertex shader.
- No `Math.random()`, `Date.now()` or `performance.now()` anywhere except `clock.ts`. Use the seeded generator.
- Drawing `t = 31.5` must give the same picture whether we played up to it or jumped straight there.
- Create all buffers during loading. **Allocate nothing during playback**: no `new`, array literals or closures inside the frame loop.

This gives smooth playback on slow devices (a dropped frame never slows the film), instant seeking, and an export in which every frame is perfect.

**Clock.** In live mode, use `performance.now()` and gently correct it towards `audioContext.currentTime` when they differ by more than 40 ms. In export mode, `t = frame / 60`. Pause the film and the audio when the tab is hidden, and resume from the same `t`.

---

## 6. Fireworks engine

### 6.1 World and camera

- Units are arbitrary "metres". Perspective camera, vertical field of view 50°.
- **Landscape:** base distance 90, so about 84 units of height are visible.
- **Portrait:** base distance 190. Place each shell at `x * 0.5` and `y * 1.8 + 4`, so shells stack up the tall frame instead of leaving its sides.
- The waterline is at `y = -24` in landscape and `y = -44` in portrait.
- Stars go out when they reach the waterline: discard any star fragment below it. Only the reflection pass draws there.

### 6.2 Motion (verified against numerical integration)

Stars slow down through air drag and then fall. This is the exact solution of `v' = -k·v - g`:

```
e(t) = (1 - exp(-k t)) / k
p(t) = center + v0 * e(t)  -  (0, (g / k) * (t - e(t)), 0)
```

A tail is the same formula evaluated at earlier times. That is why trails curve correctly and need no history buffer.

### 6.3 Star shader: use this code as the starting point

Each star is one instanced ribbon: 28 segments, two vertices per step, drawn as a `TRIANGLE_STRIP`. Set `aS = (i / 28) ^ 1.6` so detail gathers near the head. Blend with `gl.blendFunc(gl.ONE, gl.ONE)` into an `RGBA16F` target. One draw call per shell.

`star.vert`

```glsl
#version 300 es
precision highp float;
// per-vertex: aS = 0 at the glowing head, 1 at the end of the tail; aSide = -1 or +1
layout(location=0) in vec2 aRibbon;      // (aS, aSide)
// per-star (instanced)
layout(location=1) in vec4 aVel;         // xyz = launch velocity (world units/s), w = life multiplier
layout(location=2) in vec4 aSeed;        // four randoms 0..1
uniform mat4  uViewProj;
uniform vec2  uResolution;               // drawing-buffer pixels
uniform vec3  uCenter;                   // burst point
uniform float uAge, uLife, uDrag, uGravity, uTail, uWidth, uStitch;
out float vS; out float vSide; out float vThread; out float vHeat; out float vFade; out vec4 vSeed;

// exact solution of  v' = -k v - g  (no integration, no per-frame state)
vec3 starPos(float t){
  float e = (1.0 - exp(-uDrag * t)) / uDrag;
  vec3 p = uCenter + aVel.xyz * e;
  p.y -= (uGravity / uDrag) * (t - e);
  return p;
}
void main(){
  float life  = uLife * aVel.w;
  float s     = aRibbon.x;
  float emitT = max(uAge - s * uTail, 0.0);          // when this bit of thread was laid down
  vec4 a = uViewProj * vec4(starPos(emitT), 1.0);
  vec4 b = uViewProj * vec4(starPos(emitT + 0.02), 1.0);
  vec2 d = (b.xy / b.w - a.xy / a.w) * uResolution;
  vec2 n = length(d) > 1e-4 ? normalize(vec2(-d.y, d.x)) : vec2(0.0, 1.0);
  float px   = uWidth * uResolution.y / 2160.0 * mix(1.0, 0.35, s);
  float wide = max(px, 1.25);                        // never thinner than 1.25 px: no shimmer
  a.xy += n * aRibbon.y * wide / uResolution * 2.0 * a.w;
  gl_Position = a;

  float e = (1.0 - exp(-uDrag * emitT)) / uDrag;
  vThread = (length(aVel.xyz) * e + (uGravity / uDrag) * (emitT - e)) / uStitch + aSeed.x;
  vS = s; vSide = aRibbon.y; vSeed = aSeed;
  vHeat = exp(-emitT * 2.2);                         // white-hot at the break, coloured after
  float x = clamp(uAge / life, 0.0, 1.0);
  vFade = (1.0 - smoothstep(0.62, 1.0, x)) * step(0.0, uAge) * (px / wide);
}
```

`star.frag`

```glsl
#version 300 es
precision highp float;
in float vS; in float vSide; in float vThread; in float vHeat; in float vFade; in vec4 vSeed;
uniform vec3  uHot, uThread, uEmber;                 // LINEAR colours
uniform float uIntensity, uAge, uTwinkle;
out vec4 outColor;
void main(){
  // running stitch: 64% thread, 36% gap, soft ends, antialiased at any resolution
  float c  = fract(vThread);
  float aa = fwidth(vThread) + 0.04;
  float dash = smoothstep(0.0, aa, c) * (1.0 - smoothstep(0.64, 0.64 + aa, c));
  dash = mix(dash, 0.64, smoothstep(0.5, 1.0, fwidth(vThread)));   // too small to resolve: average
  float edge = 1.0 - smoothstep(0.35, 1.0, abs(vSide));
  float tail = pow(max(1.0 - vS, 0.0), 1.6);       // max() is essential: pow(negative) = NaN = black squares
  float head = exp(-max(vS, 0.0) * 42.0);
  vec3 col = mix(uThread, uEmber, smoothstep(0.15, 0.95, vS));
  col = mix(col, uHot, clamp(vHeat + head * 0.35, 0.0, 1.0));
  float tw = mix(1.0, 0.35 + 0.65 * step(0.5, fract(uAge * (6.0 + 5.0 * vSeed.y) + vSeed.z)), uTwinkle);
  float lum = (tail * dash * 1.5 + head * 4.0) * edge * vFade * tw;
  outColor = vec4(col * lum * uIntensity, 1.0);
}
```

Keep the `max()` calls. Without them, interpolation can push `vS` slightly past 1, `pow()` returns NaN, and the bloom pass spreads that one pixel into large black squares.

### 6.4 Star patterns

```js
export function mulberry32(a){return()=>{a|=0;a=a+0x6D2B79F5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296}}
const GOLDEN = Math.PI * (3 - Math.sqrt(5));
// every function returns the launch velocity of star i of n; R = speed in units/s
export const patterns = {
  sphere:(i,n,r,R)=>{const y=1-2*(i+.5)/n,q=Math.sqrt(1-y*y),a=i*GOLDEN,v=R*(.96+.08*r());return[q*Math.cos(a)*v,y*v,q*Math.sin(a)*v]},
  ring:(i,n,r,R)=>{const a=i/n*Math.PI*2;return[Math.cos(a)*R,Math.sin(a)*R*.34+Math.cos(a)*R*.22,Math.sin(a)*R*.9]},
  palm:(i,n,r,R)=>{const arm=i%14,a=arm/14*Math.PI*2+.2,v=R*(.8+.2*r()),s=()=>(r()-.5)*.07;return[(Math.cos(a)+s())*v,(Math.sin(a)*.85+.25+s())*v,(Math.sin(a*3)*.35+s())*v]},
  // alpona: nested petal outlines, drawn face-on
  alpona:(i,n,r,R)=>{const L=[[.36,6,.30],[.68,8,.26],[1,16,.16]];const u=i/n,l=u<.18?0:u<.5?1:2;const lo=[0,.18,.5][l],hi=[.18,.5,1][l];
    const a=(u-lo)/(hi-lo)*Math.PI*2,[b,p,d]=L[l];const v=R*b*(1-d+d*Math.pow(Math.abs(Math.cos(a*p/2)),.7)*1.6);return[Math.cos(a)*v,Math.sin(a)*v,(r()-.5)*R*.05]},
};
```

Port this to TypeScript, then add:

- **crossette**: at 45% of its life each star splits into 4 that fly apart at right angles. Calculate the children from the parent's position and velocity at the split time, so it stays a pure function of `t`.
- **strobe** (*jonaki*, firefly): `sphere` with `uTwinkle = 1`, short tail, slow fall.
- **wordBurst**: a firework whose rays are the words `HAPPY NEW YEAR`, built from the stitched glyphs in Section 8. 30 rays with small random offsets in angle and 80 to 100% length. Letters grow and brighten towards the outside. Every letter rides the normal motion formula at its own fraction of the ray's speed, so the words fly out, slow down and droop. **On the left half (`cos(angle) < 0`) reverse the letter order along the ray and rotate each letter 180°**, or the words read backwards.
- **comet fan**: 9 comets from a boat, spread over 70°.

### 6.5 Shell presets

`v` speed, `k` drag, `g` gravity, tail and life in seconds, stitch in world units, width in pixels at 2160p.

| Preset | Pattern | Stars | v | k | g | Tail | Life | Stitch | Width | Intensity |
|---|---|---|---|---|---|---|---|---|---|---|
| `willowHero` | sphere | 1400 | 40 | 0.9 | 5 | 2.0 | 6.0 | 1.2 | 3 | 2.2 |
| `willowSide` | sphere | 500 | 26 | 0.9 | 5 | 1.8 | 5.0 | 1.2 | 3 | 2.0 |
| `alponaBig` | alpona | 720 | 62 | 1.9 | 2.2 | 1.0 | 4.2 | 1.1 | 3.5 | 3.0 |
| `alponaSmall` | alpona | 420 | 38 | 1.9 | 2.2 | 0.9 | 3.6 | 0.9 | 3 | 3.0 |
| `peony` | sphere | 420 | 44 | 1.8 | 4 | 0.6 | 3.0 | 1.1 | 3 | 2.2 |
| `pistil` | sphere | 160 | 18 | 1.8 | 4 | 0.4 | 3.0 | 0.9 | 3 | 2.2 |
| `palm` | palm | 196 | 40 | 1.2 | 7 | 1.3 | 4.0 | 1.1 | 5 | 2.6 |
| `ringed` | sphere + ring | 300 + 140 | 34 / 52 | 1.9 | 4 | 0.5 / 0.35 | 3.0 | 1.1 | 3 | 2.2 |
| `crossette` | crossette | 60 × 4 | 34 | 1.5 | 4 | 0.5 | 3.2 | 0.9 | 4 | 2.4 |
| `jonaki` | strobe | 260 | 30 | 1.6 | 2 | 0.15 | 4.5 | 0.9 | 4 | 2.6 |
| `wordBurst` | wordBurst | 30 rays | 44 | 1.8 | 3 | none | 3.8 | 0.5 | 3 | 2.4 |
| `count` | sphere | 120 | 20 | 2.0 | 3 | 0.4 | 1.6 | 0.8 | 3 | 1.6 |

### 6.6 What every shell also needs

1. **Rocket.** Rises for 1.6 s before the break, easing out as it climbs, with a thin stitched gold trail and a slight sideways wobble.
2. **Break flash.** A soft radial glow at the centre, full at age 0 and gone by 0.18 s. Keep it small: diameter at most 15% of screen height.
3. **Smoke.** 6 to 10 large soft noise sprites, tinted by the shell's ember colour, drifting to the right and fading over 5 s. Maximum opacity 0.06. It should be felt, not noticed.
4. **Light on the world.** Sum the light of all live shells (colour × brightness) into one value that tints the river, boats, lantern paper and low cloud.
5. **Reflection** in the river, see 7.3.

---

## 7. Scenery

### 7.1 Skyline (stitched)

Author it as polylines and convert them to ribbons with the same stitch look as the stars. Each polyline carries a start and end time so it can be *sewn on*.

`dhaka` set, left to right along the Buriganga riverbank:

- low rooftops with water tanks and a few palm trees
- **Ahsan Manzil** as the main landmark, left of centre: a wide two-storey arcaded palace, a central dome on an octagonal drum, and a broad staircase to the river
- two multi-deck river launches at a jetty, with rows of lit windows
- plain modern towers far behind, very dim
- three *nouka* (wooden boats with upturned ends) on the water, gently rocking, each with one lamp

The `generic` set keeps the towers, boats and trees and replaces the palace with a simple domed building. Use no memorials or religious buildings as a firework backdrop in either set.

Thread for the skyline is marigold at 35% intensity, so the fireworks always win.

### 7.2 The tower of light (Scene 7 only)

Use this tested geometry. It returns polylines sorted from the ground up, ready to be sewn.

```js
// Eiffel Tower as stitched 3D polylines. Unit height: y = 0 at the ground, 1 at the antenna tip.
// Returns [{ pts: [[x,y,z], ...], w: brightness, y0 }]. Sort by y0 to sew it from the ground up.
const LEVELS = [0.173, 0.348, 0.836];                       // the three platforms (57, 115, 276 of 330 m)
const KEYS = [[0,.189],[.06,.158],[.12,.130],[.173,.108],[.25,.080],[.348,.057],[.45,.040],[.6,.0265],[.75,.018],[.836,.0145],[.9,.009]];
const half = y => { for (let i = 1; i < KEYS.length; i++) if (y <= KEYS[i][0]) {
  const [a,A] = KEYS[i-1], [b,B] = KEYS[i]; return A + (B - A) * (y - a) / (b - a); } return .006; };
const leg = y => y < .348 ? Math.min(.076 - .075 * y, half(y)) : half(y);   // leg thickness; legs merge above platform 2
export function eiffelTower() {
  const out = [], add = (pts, w) => out.push({ pts, w, y0: Math.min(...pts.map(p => p[1])) });
  const quad = [[1,1],[-1,1],[-1,-1],[1,-1]];
  const at = (sx, sz, y, i, j) => { const h = half(y), l = leg(y); return [sx * (h - i * l), y, sz * (h - j * l)]; };
  for (const [sx, sz] of quad) {
    const N = 58, ys = Array.from({ length: N + 1 }, (_, i) => .836 * (i / N) ** 1.1);
    for (const [i, j] of [[0,0],[1,0],[0,1],[1,1]]) add(ys.map(y => at(sx, sz, y, i, j)), i + j ? .7 : 1);
    for (let n = 0; n < N; n++) {                           // X bracing on the two outer faces of each leg
      const a = ys[n], b = ys[n + 1];
      add([at(sx, sz, a, 0, 0), at(sx, sz, b, 1, 0)], .35); add([at(sx, sz, a, 1, 0), at(sx, sz, b, 0, 0)], .35);
      add([at(sx, sz, a, 0, 0), at(sx, sz, b, 0, 1)], .35); add([at(sx, sz, a, 0, 1), at(sx, sz, b, 0, 0)], .35);
    }
  }
  const square = (y, r, w) => add([[r,y,r],[-r,y,r],[-r,y,-r],[r,y,-r],[r,y,r]], w);
  LEVELS.forEach((y, k) => { for (let s = 0; s < 3; s++) square(y + s * .007, half(y) + [.012,.010,.007][k], 1.3); });
  for (let f = 0; f < 4; f++) for (const lift of [0, .012]) { // the four great arches under platform 1
    const pts = []; for (let i = 0; i <= 40; i++) { const a = Math.PI * i / 40, r = .100 + lift;
      const u = Math.cos(a) * r, y = .045 + Math.sin(a) * (.098 + lift), h = half(y) - .004;
      pts.push([[u,y,h],[h,y,u],[u,y,-h],[-h,y,u]][f]); } add(pts, .8); }
  add([[0,.836,0],[0,1,0]], 1.4);
  for (const [sx, sz] of quad) add([[sx * .012,.86,sz * .012],[0,.93,0]], .9);
  return out.sort((a, b) => a.y0 - b.y0);
}
```

- Scale by 46 world units, base on the waterline at `x = 0`, turned 24° so two sides are visible. In portrait scale by 62.
- Marigold thread, with platforms in the hot colour `#FFF6E0`. Give it a warm bloom halo, but keep single threads readable.
- **Beacon:** two soft beams from the top, opposite each other, sweeping one slow turn in 6 s. Peak opacity 0.12, fading with distance.
- **Glints:** about 120 tiny points sparkle at random places on the tower, each soft and small. They must never add up to a full-tower flash.
- Its reflection is the best one in the film: bright, tall and rippling.
- While it is visible, dim the Dhaka skyline to 12% and slide the palace out of its way with the camera. A low row of dotted rooftops stands behind the tower.

### 7.3 River

- Render sky and fireworks a second time with a camera mirrored at the waterline, at half resolution, then sample that with a rippled offset.
- The ripple is two scrolling noise layers. Stretch reflections vertically: more with distance, less near the viewer.
- Reflection strength 0.55 at the horizon, fading to 0.15 at the bottom of the frame.
- Break horizontal highlights into short dashes so the water looks stitched too.

### 7.4 Sky

- Vertical gradient `--night-top` → `--night-low`.
- About 220 stars drawn as tiny cross-stitches, three brightness levels, very slow twinkle.
- A barely visible woven texture (3% strength). It is the hint that prepares the ending.

---

## 8. Stitched lettering

Single-line stroke paths in a box 100 wide × 140 tall, `y` pointing down. Letter spacing 25, word gap 70.

```ts
export const GLYPHS: Record<string, string> = {
  "0": "M50 4 C18 4 8 36 8 70 C8 104 18 136 50 136 C82 136 92 104 92 70 C92 36 82 4 50 4",
  "1": "M22 34 L54 6 L54 136",
  "2": "M12 38 C12 16 28 4 50 4 C74 4 88 18 88 40 C88 72 40 98 10 136 L92 136",
  "3": "M14 24 C22 10 34 4 50 4 C72 4 86 16 86 36 C86 56 70 66 46 66 C74 66 92 78 92 100 C92 124 74 136 50 136 C30 136 16 128 8 112",
  "4": "M70 136 L70 4 L8 96 L94 96",
  "5": "M84 4 L24 4 L18 62 C26 54 38 50 50 50 C76 50 92 68 92 92 C92 118 74 136 48 136 C30 136 16 128 8 114",
  "6": "M78 12 C46 0 8 34 8 90 C8 118 26 136 50 136 C74 136 92 118 92 94 C92 70 74 54 50 54 C28 54 10 70 8 90",
  "7": "M8 4 L92 4 C64 44 46 88 40 136",
  "8": "M50 66 C28 66 16 52 16 36 C16 16 30 4 50 4 C70 4 84 16 84 36 C84 52 72 66 50 66 C24 66 8 80 8 101 C8 122 26 136 50 136 C74 136 92 122 92 101 C92 80 76 66 50 66",
  "9": "M92 50 C90 70 72 86 50 86 C26 86 8 70 8 46 C8 22 26 4 50 4 C74 4 92 22 92 50 C92 106 54 140 22 128",
  "H": "M10 4 L10 136 M90 4 L90 136 M10 70 L90 70",
  "A": "M6 136 L50 4 L94 136 M22 88 L78 88",
  "P": "M12 136 L12 4 L52 4 C78 4 92 20 92 40 C92 62 78 76 52 76 L12 76",
  "Y": "M6 4 L50 70 L94 4 M50 70 L50 136",
  "N": "M10 136 L10 4 L90 136 L90 4",
  "E": "M88 4 L12 4 L12 136 L88 136 M12 68 L74 68",
  "W": "M2 4 L27 136 L50 44 L73 136 L98 4",
  "R": "M12 136 L12 4 L52 4 C78 4 92 20 92 40 C92 62 78 76 52 76 L12 76 M50 76 L92 136",
};
```

Sample each path evenly by arc length on the CPU at load time (`SVGPathElement.getPointAtLength` is fine) and store the points for the GPU. Draw as stitched ribbons: 64% dash, 36% gap.

**Sewing animation:** reveal by arc length with a bright needle point at the leading end. **Unpicking:** the same in reverse, 30% faster, with the loose thread falling a little.

---

## 9. The film, second by second

The film is 60.0 s. **Midnight is exactly at t = 30.0.** Every scene has its own visual style, so the minute never repeats itself.

| # | Time | Scene | Style | What happens |
|---|---|---|---|---|
| 1 | 0–6 | **The needle** | Minimal, near black | Silence. One point of light falls slowly, trailing a single thread, and touches still water at 3.0. One ring spreads. In its glow, a small stitched `2026` appears and floats. |
| 2 | 6–14 | **Sewing the city** | Line drawing | The needle leaves the water and races left to right, sewing rooftops, palace, launches and boats. Windows light up behind it. The `2026` is unpicked at 12–13.5. |
| 3 | 14–20 | **Twelve lanterns** | Warm, soft, floating | Twelve *fanush* (paper sky lanterns), one for each month of 2026, rise from the boats and drift up. Each goes out gently at a different height. The camera tilts up with them to an empty sky. |
| 4 | 20–30 | **Ten stitches** | Graphic, rhythmic | A large stitched numeral each second: `10` at 20.0 down to `1` at 29.0. One small `count` shell breaks beside each. At 29.3 all light and sound fade out. A single rocket is already climbing. |
| 5 | 30–35 | **Midnight gold** | Grand, slow | **30.0: one enormous golden willow fills the sky.** Hold on it and let it breathe. The city turns gold and the river becomes a second sky. Silver willows answer on both sides. |
| 6 | 35–39.5 | **Alpona** | Ornamental, geometric | Floor-painting flowers open face-on, petal inside petal, in rice white and vermilion. The camera rolls by 3° at most. |
| 7 | 39.5–47 | **Tower of light** | Romantic, golden, iconic | The last alpona petals fall as embers, and the needle catches one. From 39.5 to 41.5 it sews an **Eiffel Tower** from the ground to the tip, with its reflection. The beacon beams switch on at 41.5. Two **word fireworks** open left and right, gold then pink, spelling `HAPPY NEW YEAR` along every ray. Coloured shells and glints follow. From 46.2 the tower is unpicked from top to bottom, and its loose golden threads shoot up as the first rockets of the finale. |
| 8 | 47–52 | **The garden finale** | Colourful, dense | Every kind of shell in every colour, layered with comet fans from the boats, over Dhaka again. It ends in a full-width gold curtain at 51.0. |
| 9 | 52–60 | **The quilt** | Quiet, intimate | Described below. |

### Scene 9 in detail

- **52.0–53.0** Everything fades except the drifting gold embers of the last willow.
- **53.0–55.2** The embers stop falling and stream together along curved paths into a stitched **2027**. Calculate it as `mix(starPos(t), glyphPoint, ease)` plus a curl offset that reaches zero on arrival. Stagger the arrivals from left to right.
- **55.2–56.4** `HAPPY NEW YEAR` is sewn beneath in rice white, at 28% of the numerals' height.
- **56.0–58.6** The camera pulls back. The frame shrinks to 78% and we see that the night is a **piece of indigo cloth**: woven texture, soft folds, and a hand-stitched border of vines, fish, lotus and paisley in vermilion, marigold, green and white. The fireworks were embroidery all along.
- **58.6–59.2** The needle ties a small knot in the lower right corner, and the thread is cut with a tiny sparkle.
- **59.2–60** Still. Only the cloth breathes. The wish line, then `wishBn`, then the names fade in as DOM text.

In portrait, stack `HAPPY` / `NEW YEAR` on two lines and set `2027` to 78% of the frame width.

### Camera

Smooth, slow and motivated. Use Catmull-Rom or eased keyframes with continuous velocity, no cuts and no shake, except a 0.15-unit settle at 30.0.

| t | Distance (× base) | Look-at y | Note |
|---|---|---|---|
| 0 | 0.55 | −22 | close to the water |
| 6 | 0.60 | −20 | |
| 14 | 1.00 | −6 | city revealed |
| 20 | 0.95 | 14 | follows the lanterns |
| 29.5 | 0.90 | 14 | slow push in |
| 31 | 1.12 | 4 | the break pushes us back |
| 35 | 1.05 | 4 | |
| 39.5 | 1.00 | 4 | |
| 41.5 | 0.98 | 1 | whole tower and its reflection in frame |
| 46.2 | 1.02 | 2 | very slow quarter-orbit of 12° around the tower |
| 47 | 1.08 | 2 | |
| 52 | 1.10 | 2 | |
| 56–60 | 1.10 | 4 | fixed; the quilt pass does the pull-back |

---

## 10. Shell cue sheet

Times are **break** times. The rocket launches 1.6 s earlier. Positions are landscape world units.

| t | Preset | Thread | x | y |
|---|---|---|---|---|
| 20–29, every 1.0 | `count` | alternate marigold, vermilion | alternate −38, 38 | 10 to 20 |
| **30.0** | `willowHero` | marigold | 0 | 14 |
| 31.8 | `willowSide` | silver | −46 | 10 |
| 32.6 | `willowSide` | silver | 46 | 10 |
| 34.0 | `willowSide` | marigold | 0 | 22 |
| 35.3 | `alponaBig` | rice white | 0 | 6 |
| 36.3 | `alponaSmall` | vermilion | −44 | 12 |
| 36.9 | `alponaSmall` | vermilion | 44 | 12 |
| 37.9 | `alponaBig` + `pistil` | vermilion + marigold | 0 | 8 |
| **42.0** | `wordBurst` | marigold | −38 | 9 |
| **43.2** | `wordBurst` | pink | 38 | 11 |
| 44.3 | `peony` + `pistil` | green + marigold | −36 | 14 |
| 45.0 | `jonaki` | silver | 36 | 16 |
| 45.7 | `crossette` | teal | −30 | 20 |
| 47.0–50.6, every 0.4 | seeded choice of `peony`, `palm`, `ringed`, `crossette`, `jonaki`, `alponaSmall` | all threads, never the same twice in a row | −52 to 52, never within 22 units of the previous one | 4 to 24 |
| 47.0–50.5, every 0.5 | comet fan | marigold | boats in turn | waterline |
| **51.0** | three `willowHero` together | marigold | −40, 0, 40 | 16 |

Keep the cues as typed data in `cues.ts`, not as code. Changing the show must mean editing a table.

---

## 11. Image quality

Render order for each frame:

1. Reflection pass (half resolution, HDR)
2. Main scene into an `RGBA16F` target: sky → far towers → smoke → fireworks → skyline → river → boats → lanterns → lettering
3. Bloom: 6-level downsample and tent-filter upsample chain in HDR, strength about 0.09, no hard threshold
4. Quilt pass (only for t > 56)
5. Final pass: exposure → tone map → vignette (8%) → fine grain (1.2%) → sRGB → **dither**

- **Tone map:** `c = 1.0 - exp(-c * 1.15)`, applied in linear light before sRGB.
- **Exposure** comes from keyframes in the timeline, not from measuring the picture, so it is identical in the export.
- **Dither** with ±0.5/255 blue or triangular noise. Without it, a dark sky shows visible bands.
- Lines never get thinner than 1.25 px. Fade their alpha instead. This is what removes shimmer.
- `EXT_color_buffer_float` is required for HDR. If it is missing, fall back to `RGBA8` with lower intensities. If WebGL2 is missing, show the poster image and a friendly message.

---

## 12. 4K and smoothness

Be honest in the UI and in the README: **live** resolution depends on the viewer's device, while the **exported video** is always real 4K at 60 fps.

### Live playback

| Tier | Longest side | Stars | Reflection | Bloom levels |
|---|---|---|---|---|
| Ultra | 3840 | 100% | 1/2 | 6 |
| High | 2560 | 85% | 1/2 | 6 |
| Medium | 1920 | 65% | 1/3 | 5 |
| Low | 1280 | 45% | 1/4 | 4 |

- Never render more pixels than the screen has: canvas size = CSS size × `devicePixelRatio`, limited by the tier.
- Choose the starting tier behind the start screen by timing 40 frames at `t = 48.5`, the heaviest moment.
- During playback, step down one tier if the average of the last 45 frames is above 20 ms, and only at a scene boundary. Never step up during the film.
- Compile every shader and draw one frame of every shell type while loading, so nothing stutters on first use.
- Target: 60 fps on a mid-range phone at Medium and on a laptop with integrated graphics at High.

### Export: `npm run export`

```
npm run export -- --size=3840x2160 --fps=60 --out=out/newyear-2027-4k.mp4
npm run export -- --size=2160x3840 --fps=60 --out=out/newyear-2027-4k-vertical.mp4
npm run export -- --size=1080x1920 --fps=60 --out=out/newyear-2027-reel.mp4
npm run export -- --size=1280x720 --from=29 --to=33 --out=out/test.mp4
```

1. Start the built site and open it with Playwright at `?export=1`, with `deviceScaleFactor: 1` and GPU enabled.
2. For each frame, call `window.__renderFrame(i / 60)`, read the canvas, and pipe the image **straight into ffmpeg's stdin**. Never save 3,600 PNG files to disk.
3. Average **4 sub-frames** per frame (a 180° shutter) for natural motion blur. This is possible because the film is a pure function of time.
4. DOM text is not part of the canvas, so in export mode draw the wish and names into the final frame through a 2D canvas texture, after `document.fonts.ready`.
5. Encode: `libx264 -preset slow -crf 14 -pix_fmt yuv420p -colorspace bt709 -color_primaries bt709 -color_trc bt709 -movflags +faststart`.
6. Render the score with `OfflineAudioContext` at 48 kHz, save it as WAV, and mux it as AAC 320 kbit/s.
7. Print progress and time remaining, support `--resume` in 5-second segments, and finish by checking the result with `ffprobe`: size, 60 fps, 3600 frames, 60.000 s.

---

## 13. Sound, interface and safety

### Score (synthesised with Web Audio, so there is no copyright problem)

| Time | Sound |
|---|---|
| 0–6 | near silence, soft air, one low bell as the needle touches the water |
| 6–14 | quiet plucked notes following the needle, D major pentatonic, 84 BPM |
| 14–20 | warm pad and a slow flute-like line |
| 20–29.3 | one soft drum per second, rising slightly |
| 29.3–30 | **silence** |
| 30.0 | deep boom, wide pad, slow gold crackle |
| 35–52 | full theme, gentler from 39.5 to 47; each shell gets a thump and crackle panned by its `x` |
| 52–60 | theme resolves to a single bell, then the snip of the thread |

Delay each boom by 0.12 s after its light, except the hero at 30.0. Add a limiter on the master so it never clips. If `CONFIG.musicFile` is set, play that instead of the score and keep the firework effects.

### Start screen

Dark, with one stitched line slowly sewing itself. Text: `Tap to begin`, and below it, small: `Best with sound. Contains flashing light.` The tap also unlocks audio.

### Modes

- **Play now** (default): starts the film at 0.
- **Midnight mode** (`?live=1`): shows a quiet stitched countdown and starts the film by itself at **23:59:30**, so the golden willow breaks at exactly 00:00:00 Dhaka time. Calculate from `CONFIG.midnight`. The first tap unlocks audio and requests a screen wake lock. If the page is opened during the film window, join at the correct second; if after it, behave like Play now.

### After the end

Hold on the quilt. Fade in `Replay`, `Copy link` and the line `Tap the sky`. Tapping then launches a random shell where the finger is, up to 6 at a time, drawn as live embroidery inside the cloth frame.

### Controls

Appear on pointer movement or tap and hide after 2.5 s: play/pause, mute, fullscreen. Keyboard: `Space`, `M`, `F`, `R`. Touch targets at least 44 px, visible focus rings, `aria-label` on every button.

### Safety and accessibility

- **Never more than three bright flashes in any one second**, and no full-screen white flash. Limit how much total sky brightness may rise in one frame, especially in Scene 8.
- With `prefers-reduced-motion`: no camera movement, 40% of the shells, no strobes, break flashes off.
- Give the canvas `role="img"` and a one-sentence description. Announce "Happy New Year 2027" once through an `aria-live` region at t = 30.
- Handle `webglcontextlost` and `webglcontextrestored` by rebuilding all GPU resources and continuing at the current `t`.

### Sharing

Title `Happy New Year 2027`, description, an Open Graph image (1200×630) taken from t = 57.5, a stitched-star SVG favicon, `theme-color` `#0B1026`.

---

## 14. The agent team

You, the main session, are the **director**. You own the architecture, the shared contracts, the timeline and the final look. Specialists live in `.claude/agents/`. If those files are missing, create them from this table first.

| Agent | Owns (only this agent edits it) | Delivers |
|---|---|---|
| `fireworks-artist` | `src/fireworks/` | all patterns, presets, word bursts, rockets, flashes, smoke, gallery page |
| `scenery-artist` | `src/scenery/` | sky, skyline, tower of light, river, reflections, boats, lanterns |
| `textile-artist` | `src/lettering/`, `src/post/quilt*` | stitched text, sewing and unpicking, ember gathering, quilt ending |
| `sound-interface` | `src/audio/`, `src/ui/`, styles, `index.html` | score, start screen, modes, controls, accessibility, sharing tags |
| `performance-export` | `scripts/`, `src/core/quality.ts` | quality tiers, 4K export, frame-time report |
| `art-critic` | nothing, read-only | looks at stills and returns a ranked list of visual problems |
| `qa-engineer` | `tests/` only | tests, safety, browser and checklist results |

Everything else belongs to the director: `core/`, `gl/`, `film/`, `post/`, `main.ts`, `config.ts`.

### Stages

**Stage 1. Foundation (director alone).** Project setup, `git init`, clock, HDR pipeline, bloom, star shader, and one `willowHero` with rocket and flash. Write `src/core/contracts.ts`: the types for a drawable layer (`init`, `draw(t, frame)`, `dispose`), shell cues, the scene list, camera state and world light. Then send stills at ages 0.1, 0.8, 2.0 and 4.0 s to `art-critic`. **Nothing else starts until this one firework is beautiful**, because every other part inherits its look.

**Stage 2. Build in parallel.** In one message, start `fireworks-artist`, `scenery-artist`, `textile-artist` and `sound-interface` together. Give each one the sections of this brief it needs, the contracts file, its own dev-server port (5181 to 5184) and its own folder in `stills/`. While they work, write the timeline, camera and cue data.

**Stage 3. Assemble (director).** Connect everything into the nine scenes. Run `npm run stills` in landscape and portrait.

**Stage 4. Review and polish.** Run `art-critic`, `qa-engineer` and `performance-export` in parallel. Send each problem back to the agent that owns the file. Repeat until the critic scores every scene 8/10 or more and the tests pass, with a maximum of three rounds. Then fix the most visible remaining problem yourself and move on.

**Stage 5. Deploy, then export.** Follow Section 15. Deploy the site **first**, then render the 4K videos.

### Rules for the team

- One file has one owner. If an agent needs a change elsewhere, it reports the request to the director instead of editing.
- Agents return a short report: files changed, stills to look at, open problems. No long logs.
- Tell every agent the test for the whole film: *does it look like thread made of light?*
- Do not start two agents that edit the same folder.

### Working without stopping

- Do not ask questions or wait between stages. When something is unclear, choose the option that best fits Section 2, write one line in `DECISIONS.md`, and continue.
- If a command fails, read the error and try a different fix. After three failed attempts, use the simplest working alternative and record it.
- If one task is blocked, continue with every other task that does not depend on it.
- Keep `PROGRESS.md` up to date with the current stage, what is finished and what is next. If the session is interrupted, read it and continue from there.
- Commit after each stage.
- Finish only when Section 16 is complete, or when the only remaining step truly needs the owner. In that case, list exactly what is needed in one message.

### Check your own work by looking

- Support `?t=31.5&paused=1` to freeze any moment and `?debug=1` for a small panel with time, fps, tier, draw calls and star count.
- `npm run stills` saves screenshots at 4, 11, 17, 25, 30.1, 31.5, 34, 37, 40.5, 42.8, 44.8, 49, 51.8, 54.5, 57 and 59.8, in landscape **and** portrait.
- **Open the screenshots and judge them** against this list before calling something done:
  - Can I see separate stitches in the trails, or only a blur?
  - Is the colour rich, or washed out to white?
  - Is the black really dark, with no grey fog from bloom?
  - Any black squares, hard circle edges, banding or cropped shells?
  - Can I read the words in the word fireworks, on the left side as well as the right?
  - Is the tower clearly recognisable, with single threads visible?
  - Does each scene look clearly different from the previous one?
- Headless browsers often use slow software rendering. Use them to judge the picture, never the frame rate. Say clearly if you could not measure fps on a real GPU.

### Tests to write

- `starPos` matches a small-step numerical integration to within 0.1 units.
- `renderFrame(31.5)` gives the same pixels when jumped to and when played up to.
- Scenes cover 0 to 60 with no gaps or overlaps. The hero break is at exactly 30.0.
- Every shell in the cue sheet stays inside the frame in landscape and portrait at its widest point. The curtain at 51.0 is the only exception: it should run off the edges.
- In Midnight mode, film time 30.0 equals `CONFIG.midnight`, for viewers in different time zones.
- Names from the link are escaped and limited in length.

### Rules

- If something in this brief is impossible or would look worse, say so and propose the closest alternative. Do not change it silently.
- Values in the tables are starting points. You may tune numbers by up to 30% to improve the look; list what you changed in `DECISIONS.md`.
- No placeholder code, no `TODO`, no `any`, no console errors.
- Deploy only to the Vercel project named below. Do not push to a Git remote, buy a domain, change other Vercel projects or delete anything outside this folder.

---

## 15. Deploy to Vercel

1. Add `vercel.json`: framework `vite`, output directory `dist`, long-lived immutable caching for `/assets/*`, and `X-Content-Type-Options: nosniff`. Add `.vercelignore` with `out/`, `stills/`, `tests/` and `node_modules/`. The 4K files must not be uploaded with the site.
2. Run `npm run build` and the full test suite. Do not deploy a failing build.
3. Check the login with `npx vercel whoami`.
   - **Logged in:** `npx vercel deploy --prod --project happy-new-year-2027 --create-if-missing --yes --verify`. If the account has several teams, add `--scope` with the personal account.
   - **Not logged in:** `npx vercel deploy --temporary`. It needs no account and prints a live link and a claim link. Give the owner **both**, and say clearly that the site expires unless it is claimed.
4. Open the live address in a clean browser with no login. If it shows a Vercel login page, use the project's public production domain. If that is protected too, tell the owner which setting to change.
5. On the live site, check: start screen, sound after tap, the frame at 30.1, the quilt ending, portrait size, a `#to=` link and `?live=1`. Fix and redeploy if anything fails.
6. Add the final address to the Open Graph tags and README, and redeploy once.

---

## 16. Finished means

- [ ] The film runs for 60.0 s and midnight lands on 30.0
- [ ] Nine scenes, nine clearly different styles
- [ ] Every glowing line reads as thread
- [ ] The Eiffel Tower scene works, and its words read correctly on both sides
- [ ] The quilt reveal works in landscape and portrait
- [ ] No stutter, popping, shimmer, banding or black squares
- [ ] Never more than three bright flashes in one second; reduced motion works
- [ ] Works in Chromium, Firefox and WebKit through Playwright, at phone and desktop sizes
- [ ] `npm run build` has no errors, and the initial JavaScript is under 150 KB gzipped
- [ ] The site is live on Vercel and was checked on its public address
- [ ] Landscape 4K, vertical 4K and 1080×1920 videos are in `out/` and pass the `ffprobe` check
- [ ] The README explains running, editing names, exporting and deploying

**Final message to the owner:** the live link, a personalised example link, the Midnight mode link, where the videos are, which values you changed, and anything you could not verify, such as fps on a real phone. Keep it under 200 words.

---

## 17. Short follow-up prompts for the owner

**The fireworks look flat**
> Ask art-critic to compare the stills at 31.5 and 44.8. Increase the contrast between bright heads, coloured tails and dark gaps. Reduce bloom radius before bloom strength. Show before and after side by side, then redeploy.

**It is not smooth**
> Ask performance-export to profile t = 47 to 52 on a real GPU and report CPU time, GPU time, draw calls and allocations per frame. Fix the largest cost first, then redeploy.

**The ending does not feel special**
> Ask textile-artist for three versions of t = 52 to 60 with different timing and cloth lighting, as short preview videos. Recommend one.

**Make it personal**
> Set the name to ___ and the wish to ___. Check that it fits in portrait and landscape, export the vertical 4K video, and redeploy.

**Continue after an interruption**
> Read PROGRESS.md and DECISIONS.md, then continue until Section 16 is complete.
