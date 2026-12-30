// The whole soundtrack, synthesised. The score is a list of events in FILM time; each event can be
// entered part-way through, so play(fromT) is correct after a seek, a resume or a Midnight-mode join.
import { CONFIG } from '../config';
import type { CometCue, Score, ShellCue } from '../core/contracts';
import { DURATION, MIDNIGHT_T } from '../core/contracts';
import { mulberry32, type Rng } from '../core/rng';

/** breakpoints of an automation curve: [seconds after the event starts, value] */
type Curve = readonly (readonly [number, number])[];

interface Buffers { noise: AudioBuffer; crackle: AudioBuffer; gold: AudioBuffer; strobe: AudioBuffer; impulse: AudioBuffer }

interface Out { dry: AudioNode; wet: AudioNode; sources: Set<AudioScheduledSourceNode> }

/** one event being scheduled */
interface Voice {
  ctx: BaseAudioContext;
  buf: Buffers;
  out: Out;
  when: number; // context time
  offset: number; // seconds of the event already past
  /** the voice's last nodes: detached when its sources end, so finished voices cost nothing */
  tails: AudioNode[];
}

interface Cue { t: number; dur: number; music: boolean; make(v: Voice): void }

const LOOKAHEAD = 1.6;
const BEAT = 60 / 84;
/** film time -> gain: the held breath before midnight, and a clean end */
const GATE: Curve = [[0, 1], [29.08, 1], [29.32, 0], [MIDNIGHT_T - 0.006, 0], [MIDNIGHT_T, 1], [59.6, 1], [DURATION, 0]];

const hz = (midi: number): number => 440 * Math.pow(2, (midi - 69) / 12);

// ------------------------------------------------------------------------------------- building blocks

function automate(param: AudioParam, curve: Curve, when: number, offset: number): void {
  let value = curve[0][1];
  for (let i = 1; i < curve.length; i++) {
    const [t0, v0] = curve[i - 1];
    const [t1, v1] = curve[i];
    if (offset >= t1) { value = v1; continue; }
    if (offset > t0) value = v0 + ((v1 - v0) * (offset - t0)) / (t1 - t0);
    break;
  }
  param.setValueAtTime(value, when);
  for (const [t, v] of curve) if (t > offset) param.linearRampToValueAtTime(v, when + t - offset);
}

function gainNode(v: Voice, curve: Curve): GainNode {
  const g = v.ctx.createGain();
  automate(g.gain, curve, v.when, v.offset);
  return g;
}

/** source chain -> pan -> dry bus, and a share of it to the reverb */
function route(v: Voice, from: AudioNode, pan: number, send: number): void {
  const p = v.ctx.createStereoPanner();
  p.pan.value = Math.max(-1, Math.min(1, pan));
  from.connect(p);
  p.connect(v.out.dry);
  v.tails.push(p);
  if (send > 0) {
    const s = v.ctx.createGain();
    s.gain.value = send;
    p.connect(s).connect(v.out.wet);
  }
}

function run(v: Voice, src: AudioScheduledSourceNode, dur: number, bufferOffset?: number): void {
  v.out.sources.add(src);
  const { tails } = v;
  src.onended = () => {
    v.out.sources.delete(src);
    src.disconnect();
    for (const node of tails) node.disconnect();
  };
  if (bufferOffset === undefined) src.start(v.when);
  else (src as AudioBufferSourceNode).start(v.when, bufferOffset);
  src.stop(v.when + Math.max(0, dur - v.offset) + 0.05);
}

function osc(v: Voice, type: OscillatorType, freq: Curve, dur: number, detune = 0): OscillatorNode {
  const o = v.ctx.createOscillator();
  o.type = type;
  o.detune.value = detune;
  automate(o.frequency, freq, v.when, v.offset);
  run(v, o, dur);
  return o;
}

function noise(v: Voice, type: BiquadFilterType, freq: Curve, q: number, dur: number): BiquadFilterNode {
  const src = v.ctx.createBufferSource();
  src.buffer = v.buf.noise;
  src.loop = true;
  const f = v.ctx.createBiquadFilter();
  f.type = type;
  f.Q.value = q;
  automate(f.frequency, freq, v.when, v.offset);
  src.connect(f);
  run(v, src, dur, v.offset % v.buf.noise.duration);
  return f;
}

const flat = (value: number): Curve => [[0, value]];
/** struck sound: fast attack, then an approximately exponential decay */
const struck = (g: number, dur: number, attack = 0.006): Curve =>
  [[0, 0], [attack, g], [dur * 0.16, g * 0.5], [dur * 0.4, g * 0.18], [dur * 0.7, g * 0.05], [dur, 0]];
const held = (g: number, dur: number, attack: number, release: number): Curve =>
  [[0, 0], [attack, g], [Math.max(attack, dur - release), g * 0.85], [dur, 0]];

// ---------------------------------------------------------------------------------------- instruments

type Add = (t: number, dur: number, make: (v: Voice) => void) => void;

function instruments(add: Add) {
  const tone = (t: number, type: OscillatorType, f: Curve, g: Curve, dur: number, pan = 0, send = 0): void =>
    add(t, dur, (v) => {
      const env = gainNode(v, g);
      osc(v, type, f, dur).connect(env);
      route(v, env, pan, send);
    });

  const hiss = (t: number, type: BiquadFilterType, f: Curve, q: number, g: Curve, dur: number, pan = 0, send = 0): void =>
    add(t, dur, (v) => {
      const env = gainNode(v, g);
      noise(v, type, f, q, dur).connect(env);
      route(v, env, pan, send);
    });

  return {
    tone,
    hiss,
    bell(t: number, midi: number, g: number, dur: number, pan = 0): void {
      const ratios = [1, 2.0, 2.76, 5.4];
      const gains = [1, 0.42, 0.24, 0.09];
      ratios.forEach((r, i) => {
        const d = dur * (1 - i * 0.22);
        tone(t, 'sine', flat(hz(midi) * r), struck(g * gains[i], d), d, pan, 0.7);
      });
    },
    pluck(t: number, midi: number, g: number, pan: number): void {
      tone(t, 'triangle', flat(hz(midi)), struck(g, 1.1), 1.1, pan, 0.45);
      tone(t, 'sine', flat(hz(midi) * 2.003), struck(g * 0.35, 0.45), 0.45, pan, 0.2);
    },
    flute(t: number, midi: number, dur: number, g: number, pan = 0): void {
      const total = dur + 0.25;
      add(t, total, (v) => {
        const env = gainNode(v, held(g, total, 0.14, 0.35));
        const f = hz(midi);
        const main = osc(v, 'sine', flat(f), total);
        const edge = osc(v, 'triangle', flat(f * 2), total);
        const vibrato = v.ctx.createGain();
        automate(vibrato.gain, [[0, 0], [0.25, 0], [0.7, f * 0.006]], v.when, v.offset);
        osc(v, 'sine', flat(5.2), total).connect(vibrato);
        vibrato.connect(main.frequency);
        const thin = v.ctx.createGain();
        thin.gain.value = 0.1;
        main.connect(env);
        edge.connect(thin).connect(env);
        route(v, env, pan, 0.5);
      });
      hiss(t, 'bandpass', flat(hz(midi) * 2), 9, held(g * 0.35, total, 0.08, 0.35), total, pan, 0.4);
    },
    /** slightly detuned saws, spread left and right, behind a soft low-pass */
    pad(t: number, dur: number, midis: readonly number[], g: number, cutoff = 900): void {
      add(t, dur, (v) => {
        const env = gainNode(v, held(g / Math.sqrt(midis.length), dur, Math.min(1.2, dur * 0.3), Math.min(1.6, dur * 0.4)));
        for (const side of [-1, 1]) {
          const low = v.ctx.createBiquadFilter();
          low.type = 'lowpass';
          low.frequency.value = cutoff;
          low.Q.value = 0.4;
          for (const m of midis) osc(v, 'sawtooth', flat(hz(m)), dur, side * 6).connect(low);
          const p = v.ctx.createStereoPanner();
          p.pan.value = side * 0.6;
          low.connect(p).connect(env);
        }
        env.connect(v.out.dry);
        v.tails.push(env);
        const s = v.ctx.createGain();
        s.gain.value = 0.5;
        env.connect(s).connect(v.out.wet);
      });
    },
    bass(t: number, midi: number, g: number, dur: number): void {
      tone(t, 'sine', flat(hz(midi)), held(g, dur, 0.03, dur * 0.6), dur);
      tone(t, 'triangle', flat(hz(midi + 12)), struck(g * 0.3, dur), dur, 0, 0.2);
    },
    drum(t: number, f: number, g: number): void {
      tone(t, 'sine', [[0, f * 2.2], [0.07, f], [0.5, f * 0.8]], struck(g, 0.6), 0.6, 0, 0.35);
      hiss(t, 'lowpass', flat(520), 0.7, struck(g * 0.5, 0.14, 0.003), 0.14, 0, 0.3);
    },
    /** the thump of a shell breaking; size 1 is an ordinary shell */
    boom(t: number, size: number, g: number, pan: number): void {
      const dur = 0.7 + size * 1.2;
      tone(t, 'sine', [[0, 120 / Math.sqrt(size)], [0.12, 58 / Math.sqrt(size) + 8], [dur, 30]], struck(g, dur), dur, pan, 0.3);
      hiss(t, 'lowpass', [[0, 1500], [0.18, 420], [dur, 80]], 0.6, struck(g * 0.9, dur, 0.004), dur, pan, 0.45);
    },
    crackle(t: number, kind: 'crackle' | 'gold' | 'strobe', g: number, pan: number, rate = 1): void {
      const length = { crackle: 1.6, gold: 5, strobe: 4 }[kind] / rate;
      add(t, length, (v) => {
        const src = v.ctx.createBufferSource();
        src.buffer = v.buf[kind];
        src.playbackRate.value = rate;
        const env = gainNode(v, [[0, g], [length * 0.6, g * 0.8], [length, 0]]);
        src.connect(env);
        route(v, env, pan, 0.35);
        run(v, src, length, v.offset * rate);
      });
    },
  };
}

// ------------------------------------------------------------------------------------------ the score

/** sorts and tags a list of events */
function collect(music: boolean, list: Cue[]): { add: Add; kit: ReturnType<typeof instruments> } {
  const add: Add = (t, dur, make) => { list.push({ t, dur, music, make }); };
  return { add, kit: instruments(add) };
}

function composeMusic(list: Cue[]): void {
  const { kit } = collect(true, list);

  // 1: air, the needle, one low bell as it touches the water
  kit.hiss(0, 'lowpass', [[0, 300], [3, 520], [8, 340]], 0.5, [[0, 0], [1.6, 0.022], [5, 0.018], [8, 0]], 8, 0, 0.5);
  kit.tone(0.5, 'sine', [[0, hz(98)], [2.5, hz(86)]], [[0, 0], [1.2, 0.009], [2.5, 0]], 2.5, 0, 0.8);
  kit.tone(3, 'sine', [[0, 1100], [0.09, 380]], struck(0.09, 0.25, 0.003), 0.25, 0, 0.8);
  kit.bell(3, 50, 0.2, 4.2);

  // 2: plucked notes follow the needle from left to right
  const sewing = [62, 66, 69, 0, 71, 69, 74, 0, 64, 69, 71, 74, 76, 0, 74, 71, 66, 71, 74, 0, 78, 81];
  sewing.forEach((m, i) => {
    const t = 6 + i * (BEAT / 2);
    if (m) kit.pluck(t, m, i % 4 === 0 ? 0.15 : 0.11, -0.7 + (1.4 * i) / (sewing.length - 1));
  });
  kit.pad(8, 6.6, [50, 57], 0.045, 500);

  // 3: warm pad and a slow flute line
  kit.pad(14, 3.4, [50, 57, 62, 66], 0.14);
  kit.pad(16.9, 2.1, [47, 54, 62, 66], 0.14);
  kit.pad(18.4, 2.2, [43, 55, 59, 62], 0.13);
  kit.flute(14.5, 69, 1.2, 0.11, -0.15);
  kit.flute(15.8, 71, 0.6, 0.1, -0.1);
  kit.flute(16.5, 74, 1.5, 0.12, 0.05);
  kit.flute(18.1, 71, 0.55, 0.09, 0.1);
  kit.flute(18.8, 69, 1.0, 0.1, 0.15);

  // 4: one soft drum per second, rising; then silence (the gate does it)
  for (let i = 0; i < 10; i++) {
    kit.drum(20 + i, 66 + i * 2.6, 0.2 + i * 0.027);
    kit.pluck(20 + i, [50, 52, 54, 57, 59, 62, 64, 66, 69, 74][i], 0.04 + i * 0.006, i % 2 ? 0.45 : -0.45);
  }
  kit.pad(24, 5.6, [38, 45, 50], 0.075, 420);

  // 5: midnight
  kit.pad(30, 6, [38, 50, 57, 62, 66, 69, 76], 0.3, 1500);
  kit.bell(30.02, 62, 0.13, 5);
  kit.bell(30.02, 74, 0.07, 4);
  kit.flute(31.4, 74, 1.3, 0.09, -0.2);
  kit.flute(32.8, 78, 1.1, 0.085, 0.2);
  kit.flute(34.0, 81, 1.0, 0.08);

  // 6 - 8: the full theme, gentler under the tower (39.5 - 47)
  const chords = [[50, 57, 62, 66], [47, 54, 59, 62], [43, 55, 59, 62], [45, 52, 57, 61], [50, 57, 62, 66], [43, 50, 59, 62]];
  const roots = [38, 35, 31, 33, 38, 31];
  // [beat, midi, beats]
  const theme: [number, number, number][][] = [
    [[0, 74, 1.5], [1.5, 76, 0.5], [2, 78, 1], [3, 81, 1]],
    [[0, 78, 1.5], [1.5, 76, 0.5], [2, 74, 2]],
    [[0, 71, 1], [1, 74, 1], [2, 76, 1.5], [3.5, 74, 0.5]],
    [[0, 76, 2], [2, 69, 1], [3, 71, 1]],
    [[0, 74, 1], [1, 78, 1], [2, 81, 1.5], [3.5, 83, 0.5]],
    [[0, 81, 1], [1, 78, 1], [2, 76, 1], [3, 78, 1]],
  ];
  const bar = BEAT * 4;
  chords.forEach((chord, i) => {
    const t = 35 + i * bar;
    const gentle = t > 39 && t < 45;
    const g = gentle ? 0.55 : 1;
    kit.pad(t, bar + 0.6, chord, 0.17 * (gentle ? 0.75 : 1), gentle ? 800 : 1300);
    kit.bass(t, roots[i], 0.13 * g, BEAT * 1.8);
    kit.bass(t + BEAT * 2, roots[i] + 7, 0.09 * g, BEAT * 1.6);
    for (const [beat, midi, beats] of theme[i]) {
      kit.flute(t + beat * BEAT, midi, beats * BEAT * 0.9, 0.115 * (gentle ? 0.85 : 1), 0.1);
    }
    for (let k = 0; k < 8; k++) {
      const note = chord[[0, 2, 1, 3, 2, 3, 1, 2][k]] + 12;
      kit.pluck(t + (k * BEAT) / 2, note, 0.075 * (gentle ? 0.5 : 1), k % 2 ? 0.4 : -0.4);
    }
  });
  for (let t = 47; t < 51.4; t += BEAT) kit.drum(t, 72, 0.17);
  kit.bell(51.0, 74, 0.1, 3);

  // 9: the theme resolves to a single bell, then the thread is cut
  kit.pad(52.1, 5.2, [38, 50, 57, 62, 66], 0.15, 800);
  [81, 78, 74, 71, 69].forEach((m, i) => kit.pluck(52.6 + i * BEAT, m, 0.085 - i * 0.008, 0.35 - i * 0.18));
  kit.flute(55.2, 74, 1.4, 0.06);
  kit.bell(57.0, 74, 0.17, 2.9);
  kit.bell(57.0, 62, 0.08, 2.9);
  // needle knot, snip of two blades, a tiny sparkle
  kit.hiss(58.65, 'bandpass', [[0, 1800], [0.3, 2600]], 3, [[0, 0], [0.12, 0.02], [0.3, 0]], 0.3, 0.45);
  kit.hiss(59.02, 'highpass', flat(3800), 0.8, struck(0.2, 0.035, 0.001), 0.035, 0.45, 0.2);
  kit.hiss(59.1, 'highpass', flat(5200), 0.8, struck(0.26, 0.05, 0.001), 0.05, 0.45, 0.25);
  kit.tone(59.12, 'sine', flat(3520), struck(0.028, 0.45), 0.45, 0.5, 0.8);
  kit.tone(59.16, 'sine', flat(4699), struck(0.02, 0.35), 0.35, 0.4, 0.8);
}

function composeEffects(list: Cue[], shells: readonly ShellCue[], comets: readonly CometCue[]): void {
  const { kit } = collect(false, list);

  for (const s of shells) {
    if (s.rocket === false) continue; // shares its partner's break
    const hero = s.preset === 'willowHero' && s.t === MIDNIGHT_T;
    const t = s.t + (hero ? 0 : 0.12); // sound arrives after the light
    const pan = (s.x / 52) * 0.8;
    const r = 0.85 + ((s.seed * 37) % 100) / 330;
    switch (s.preset) {
      case 'count':
        kit.boom(t, 0.45, 0.13, pan);
        kit.crackle(t + 0.05, 'crackle', 0.05, pan, 1.5);
        break;
      case 'willowHero':
        kit.boom(t, hero ? 2.4 : 1.5, hero ? 0.72 : 0.27, pan);
        if (hero) {
          kit.tone(t, 'sine', [[0, 62], [0.4, 41], [3.6, 28]], struck(0.4, 3.6, 0.008), 3.6);
          kit.crackle(t + 0.35, 'gold', 0.3, -0.5, r);
          kit.crackle(t + 0.9, 'gold', 0.26, 0.5, 0.87);
        } else kit.crackle(t + 0.3, 'gold', 0.16, pan, r);
        break;
      case 'willowSide':
        kit.boom(t, 1.1, 0.27, pan);
        kit.crackle(t + 0.25, 'gold', 0.16, pan, r * 1.15);
        break;
      case 'jonaki':
        kit.boom(t, 0.8, 0.2, pan);
        kit.crackle(t + 0.2, 'strobe', 0.14, pan, r);
        break;
      case 'crossette':
        kit.boom(t, 0.8, 0.23, pan);
        kit.boom(t + 1.44, 0.3, 0.1, pan);
        kit.crackle(t + 1.44, 'crackle', 0.18, pan, 1.4);
        break;
      case 'wordBurst':
        kit.boom(t, 1.2, 0.27, pan);
        kit.crackle(t + 0.3, 'crackle', 0.12, pan, 0.7);
        kit.bell(t + 0.1, s.thread === 'pink' ? 78 : 81, 0.05, 2.2, pan);
        break;
      default: {
        const big = s.preset === 'alponaBig';
        kit.boom(t, big ? 1.3 : 0.9, big ? 0.32 : 0.22, pan);
        kit.crackle(t + 0.18, 'crackle', big ? 0.13 : 0.1, pan, r);
      }
    }
  }

  for (const c of comets) {
    kit.hiss(c.t, 'bandpass', [[0, 500], [0.8, 2600]], 1.6, [[0, 0], [0.12, 0.09], [0.9, 0]], 0.9, (c.boat - 1) * 0.55, 0.25);
  }
}

// ------------------------------------------------------------------------------------------ rendering

function crackleBuffer(ctx: BaseAudioContext, seconds: number, rnd: Rng, grains: number, decay: number, blink = 0): AudioBuffer {
  const rate = ctx.sampleRate;
  const buffer = ctx.createBuffer(2, Math.round(seconds * rate), rate);
  const left = buffer.getChannelData(0);
  const right = buffer.getChannelData(1);
  for (let i = 0; i < grains; i++) {
    // denser near the start; `blink` snaps the grains to a firefly rhythm
    let at = Math.pow(rnd(), 1.4) * (seconds - 0.05);
    if (blink) at = Math.floor(at * blink) / blink + rnd() * 0.012;
    const start = Math.floor(at * rate);
    const length = Math.floor((0.0008 + rnd() * 0.003) * rate);
    const amp = (0.15 + 0.85 * rnd() * rnd()) * Math.exp(-at / decay);
    const side = rnd();
    let previous = 0;
    for (let k = 0; k < length && start + k < left.length; k++) {
      const white = rnd() * 2 - 1;
      const sample = (white - previous) * 0.5 * amp * (1 - k / length); // differencing = high-pass
      previous = white;
      left[start + k] += sample * (1 - side * 0.7);
      right[start + k] += sample * (0.3 + side * 0.7);
    }
  }
  return buffer;
}

function makeBuffers(ctx: BaseAudioContext): Buffers {
  const rnd = mulberry32(1231);
  const rate = ctx.sampleRate;
  const noiseBuffer = ctx.createBuffer(1, rate * 4, rate);
  const n = noiseBuffer.getChannelData(0);
  for (let i = 0; i < n.length; i++) n[i] = rnd() * 2 - 1;
  const impulse = ctx.createBuffer(2, Math.round(rate * 2.6), rate);
  for (let c = 0; c < 2; c++) {
    const d = impulse.getChannelData(c);
    let low = 0;
    for (let i = 0; i < d.length; i++) {
      low += 0.35 * (rnd() * 2 - 1 - low); // darken the tail
      d[i] = low * Math.pow(1 - i / d.length, 2.8);
    }
  }
  return {
    noise: noiseBuffer,
    crackle: crackleBuffer(ctx, 1.6, rnd, 230, 0.55),
    gold: crackleBuffer(ctx, 5, rnd, 520, 2.2),
    strobe: crackleBuffer(ctx, 4, rnd, 300, 3, 9),
    impulse,
  };
}

/** limiter -> volume -> soft ceiling. The shaper cannot output more than CEILING, whatever arrives. */
const CEILING = 0.97;

function makeMaster(ctx: BaseAudioContext): { input: AudioNode; volume: GainNode } {
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -9;
  limiter.knee.value = 6;
  limiter.ratio.value = 20;
  limiter.attack.value = 0.003;
  limiter.release.value = 0.25;
  const volume = ctx.createGain();
  const shaper = ctx.createWaveShaper();
  const curve = new Float32Array(2049);
  const knee = 0.8;
  for (let i = 0; i < curve.length; i++) {
    const x = (i / 1024) - 1;
    const a = Math.abs(x);
    const y = a <= knee ? a : knee + (CEILING - knee) * Math.tanh((a - knee) / (CEILING - knee));
    curve[i] = Math.sign(x) * y;
  }
  shaper.curve = curve;
  limiter.connect(volume).connect(shaper).connect(ctx.destination);
  return { input: limiter, volume };
}

/** everything belonging to one play(): dropped as a whole on pause, seek or restart */
interface Session {
  out: Out;
  /** ungated path, for the owner's music file */
  direct: GainNode;
  level: GainNode;
  t0: number; // context time at which film time `fromT` sounds
  fromT: number;
  next: number;
}

function makeSession(ctx: BaseAudioContext, buf: Buffers, master: AudioNode, fromT: number, t0: number): Session {
  const level = ctx.createGain();
  level.connect(master);
  const gate = ctx.createGain();
  automate(gate.gain, GATE, t0, Math.max(0, fromT));
  gate.connect(level);
  const dry = ctx.createGain();
  dry.connect(gate);
  const wet = ctx.createGain();
  const reverb = ctx.createConvolver();
  reverb.buffer = buf.impulse;
  wet.connect(reverb).connect(gate);
  const direct = ctx.createGain();
  direct.connect(level);
  return { out: { dry, wet, sources: new Set() }, direct, level, t0, fromT, next: 0 };
}

/** schedule every event that begins before film time `until` */
function fill(ctx: BaseAudioContext, buf: Buffers, s: Session, cues: readonly Cue[], until: number, skipMusic: boolean): void {
  for (; s.next < cues.length && cues[s.next].t < until; s.next++) {
    const cue = cues[s.next];
    if (cue.music && skipMusic) continue;
    const at = s.t0 + (cue.t - s.fromT);
    const when = Math.max(at, s.t0, ctx.currentTime);
    const offset = when - at;
    if (offset < cue.dur) cue.make({ ctx, buf, out: s.out, when, offset, tails: [] });
  }
}

function playFile(ctx: BaseAudioContext, s: Session, music: AudioBuffer): void {
  const at = s.t0 - s.fromT;
  const when = Math.max(at, s.t0, ctx.currentTime);
  const offset = when - at;
  const end = Math.min(DURATION, music.duration);
  if (offset >= end) return;
  const src = ctx.createBufferSource();
  src.buffer = music;
  const env = ctx.createGain();
  env.gain.value = 0.8;
  automate(env.gain, [[0, 0.8], [DURATION - 1.5, 0.8], [DURATION, 0]], when, offset);
  src.connect(env).connect(s.direct);
  s.out.sources.add(src);
  src.start(when, offset);
  src.stop(when + end - offset);
}

/** `externalMusic`: something else plays the tune, so only the effects sound */
export function createScore(shells: readonly ShellCue[], comets: readonly CometCue[], externalMusic = false): Score {
  const cues: Cue[] = [];
  composeMusic(cues);
  composeEffects(cues, shells, comets);
  cues.sort((a, b) => a.t - b.t);
  if (externalMusic) cues.splice(0, cues.length, ...cues.filter((c) => !c.music));

  let ctx: AudioContext | null = null;
  let buffers: Buffers;
  let master: ReturnType<typeof makeMaster>;
  let tapOut: Out;
  let session: Session | null = null;
  let timer = 0;
  let muted = false;
  let fileData: Promise<ArrayBuffer | null> | null = null;
  let music: AudioBuffer | null = null;
  let fileFailed = !CONFIG.musicFile;

  if (CONFIG.musicFile) {
    fileData = fetch(CONFIG.musicFile)
      .then((r) => (r.ok ? r.arrayBuffer() : null))
      .catch(() => null);
  }

  async function loadMusic(context: BaseAudioContext): Promise<AudioBuffer | null> {
    const data = await fileData;
    if (data) {
      try {
        return await context.decodeAudioData(data.slice(0));
      } catch { /* fall through to the built-in score */ }
    }
    fileFailed = true;
    return null;
  }

  function context(): AudioContext {
    if (ctx) return ctx;
    ctx = new AudioContext();
    buffers = makeBuffers(ctx);
    master = makeMaster(ctx);
    master.volume.gain.value = muted ? 0 : 1;
    const tap = makeSession(ctx, buffers, master.input, DURATION, 0);
    // taps happen after the film: they bypass the film's gate
    tap.out.dry.disconnect();
    tap.out.dry.connect(tap.level);
    tapOut = tap.out;
    if (fileData) {
      void loadMusic(ctx).then((decoded) => {
        music = decoded;
        if (!session || !ctx) return;
        if (music) playFile(ctx, session, music);
        // the file failed: restart from here, this time with the built-in score
        else start(session.fromT + Math.max(0, ctx.currentTime - session.t0));
      });
    }
    return ctx;
  }

  function stop(): void {
    clearInterval(timer);
    const old = session;
    session = null;
    if (!old || !ctx) return;
    const now = ctx.currentTime;
    old.level.gain.setValueAtTime(1, now);
    old.level.gain.linearRampToValueAtTime(0, now + 0.03);
    for (const src of old.out.sources) src.stop(now + 0.04);
    setTimeout(() => old.level.disconnect(), 120);
  }

  function start(fromT: number): void {
    let c: AudioContext;
    try { c = context(); } catch { return; }
    stop();
    session = makeSession(c, buffers, master.input, fromT, c.currentTime + 0.05);
    if (music) playFile(c, session, music);
    pump();
    timer = window.setInterval(pump, 200);
  }

  function pump(): void {
    if (!ctx || !session) return;
    const t = session.fromT + Math.max(0, ctx.currentTime - session.t0);
    // while a music file is still loading, the score waits for it
    fill(ctx, buffers, session, cues, t + LOOKAHEAD, !fileFailed);
  }

  return {
    async unlock() {
      try {
        const c = context();
        // iPhone: play even with the ring switch off
        const audio = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
        if (audio) audio.type = 'playback';
        const blip = c.createBufferSource();
        blip.buffer = c.createBuffer(1, 1, c.sampleRate);
        blip.connect(c.destination);
        blip.start();
        await c.resume();
      } catch { /* no sound is not fatal: the film runs on its own clock */ }
    },
    play: start,
    pause: stop,
    setMuted(m) {
      muted = m;
      if (!ctx) return;
      const g = master.volume.gain;
      g.cancelScheduledValues(ctx.currentTime);
      g.setTargetAtTime(m ? 0 : 1, ctx.currentTime, 0.02);
    },
    filmTime() {
      if (!ctx || !session || ctx.state !== 'running') return null;
      const latency = Math.min(0.25, ctx.outputLatency || 0);
      return session.fromT + ctx.currentTime - session.t0 - latency;
    },
    tap(x) {
      if (!ctx) return;
      void ctx.resume();
      const list: Cue[] = [];
      const { kit } = collect(false, list);
      const pan = (x / 52) * 0.8;
      kit.boom(0.12, 0.9, 0.3, pan);
      kit.crackle(0.3, 'crackle', 0.16, pan, 0.8 + ((Math.abs(x) * 7) % 10) / 25);
      for (const cue of list) {
        cue.make({ ctx, buf: buffers, out: tapOut, when: ctx.currentTime + cue.t, offset: 0, tails: [] });
      }
    },
    async renderOffline(sampleRate) {
      const offline = new OfflineAudioContext(2, sampleRate * DURATION, sampleRate);
      const buf = makeBuffers(offline);
      const s = makeSession(offline, buf, makeMaster(offline).input, 0, 0);
      const file = fileData ? await loadMusic(offline) : null;
      if (file) playFile(offline, s, file);
      // Schedule a second at a time: thousands of waiting voices would make the render many times slower.
      const step = typeof offline.suspend === 'function' ? 1 : Infinity; // no suspend() in Firefox
      fill(offline, buf, s, cues, step + LOOKAHEAD, !!file);
      for (let t = step; t < DURATION; t += step) {
        void offline.suspend(t).then(() => {
          fill(offline, buf, s, cues, t + step + LOOKAHEAD, !!file);
          void offline.resume();
        });
      }
      return offline.startRendering();
    },
  };
}
