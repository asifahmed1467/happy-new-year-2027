// Video export (PROMPT.md Section 12).
//   npm run export -- --size=3840x2160 --fps=60 --out=out/newyear-2027-4k.mp4 [--from=0] [--to=60] [--resume]
// Extra: --samples=4  --no-build  --keep-parts
// Frames go from the page straight into ffmpeg's stdin, one 5-second segment at a time; --resume keeps
// the finished segments. The score is rendered to a WAV and muxed as AAC at the end.
import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import {
  existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync,
} from 'node:fs';
import { createRequire } from 'node:module';
import { basename, dirname, join, resolve } from 'node:path';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { chromium } from 'playwright';
import { build, preview } from 'vite';

const ROOT = resolve(import.meta.dirname, '..');
const SEGMENT_SECONDS = 5;
const DURATION = 60;
/** frames whose JPEG encode may overlap the rendering of the next one */
const IN_FLIGHT = 3;
const GPU_ARGS = ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu', '--force_high_performance_gpu'];

const args = new Map(process.argv.slice(2).map((a) => {
  const [k, ...v] = a.replace(/^--/, '').split('=');
  return [k, v.join('=')];
}));
const known = ['size', 'fps', 'out', 'from', 'to', 'samples', 'resume', 'no-build', 'keep-parts'];
for (const k of args.keys()) if (!known.includes(k)) fail(`unknown option --${k}`);

const [width, height] = (args.get('size') ?? '3840x2160').split('x').map(Number);
const fps = Number(args.get('fps') ?? 60);
const from = Number(args.get('from') ?? 0);
const to = Number(args.get('to') ?? DURATION);
const samples = Number(args.get('samples') ?? 4);
const out = resolve(args.get('out') ?? 'out/newyear-2027-4k.mp4');
if (!(width > 0 && height > 0) || width % 2 || height % 2) fail('--size must be WxH with even numbers');
if (Math.max(width, height) > 3840) fail('the film renders at most 3840 on its longest side');
if (!(fps > 0) || !(from >= 0) || !(to > from) || to > DURATION || !(samples >= 1)) fail('bad --fps/--from/--to/--samples');

const firstFrame = Math.round(from * fps);
const totalFrames = Math.round(to * fps) - firstFrame;

function fail(message: string): never {
  console.error(`export: ${message}`);
  process.exit(1);
}

/** the tool on PATH if there is one, otherwise the packaged binary */
function findTool(name: 'ffmpeg' | 'ffprobe'): string {
  try {
    execFileSync(name, ['-version'], { stdio: 'ignore' });
    return name;
  } catch {
    const require = createRequire(import.meta.url);
    const packaged = name === 'ffmpeg'
      ? (require('ffmpeg-static') as string)
      : (require('ffprobe-static') as { path: string }).path;
    if (!packaged || !existsSync(packaged)) fail(`${name} not found (run npm install)`);
    return packaged;
  }
}
const ffmpeg = findTool('ffmpeg');
const ffprobe = findTool('ffprobe');

interface VideoInfo {
  width: number;
  height: number;
  r_frame_rate: string;
  nb_read_packets: string;
  duration: string;
}
function probe(file: string): { video: VideoInfo; audio?: { codec_name: string; sample_rate: string; duration: string }; duration: number } {
  const json = JSON.parse(execFileSync(ffprobe, ['-v', 'error', '-count_packets', '-show_streams', '-show_format', '-of', 'json', file], { encoding: 'utf8' }));
  return {
    video: json.streams.find((s: { codec_type: string }) => s.codec_type === 'video'),
    audio: json.streams.find((s: { codec_type: string }) => s.codec_type === 'audio'),
    duration: Number(json.format.duration),
  };
}

// ------------------------------------------------------------------------------------------ frame sink
// The page POSTs each JPEG to this endpoint. The answer is held back while ffmpeg's pipe is full.
let sink: ((jpeg: Buffer) => Promise<void>) | null = null;
let encoderWaitMs = 0;
let jpegBytes = 0;

function receive(req: IncomingMessage, res: ServerResponse): void {
  const chunks: Buffer[] = [];
  req.on('data', (c: Buffer) => chunks.push(c));
  req.on('end', () => {
    const jpeg = Buffer.concat(chunks);
    jpegBytes += jpeg.length;
    void sink!(jpeg).then(
      () => res.writeHead(204).end(),
      (e: Error) => res.writeHead(500).end(e.message),
    );
  });
}

function startEncoder(file: string): { write(jpeg: Buffer): Promise<void>; finish(): Promise<void>; kill(): void } {
  // The browser's JPEG is full-range BT.601: convert the pixels to limited-range BT.709, not just the tags.
  const filter = 'scale=in_color_matrix=bt601:in_range=pc:out_color_matrix=bt709:out_range=tv:flags=bicubic+accurate_rnd+full_chroma_int,'
    + 'format=yuv420p,setparams=range=tv:colorspace=bt709:color_primaries=bt709:color_trc=bt709';
  const child = spawn(ffmpeg, [
    '-y', '-loglevel', 'error',
    '-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', String(fps), '-i', 'pipe:0',
    '-vf', filter,
    '-c:v', 'libx264', '-preset', 'slow', '-crf', '14', '-pix_fmt', 'yuv420p',
    '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv',
    file,
  ], { stdio: ['pipe', 'ignore', 'pipe'] });
  let errors = '';
  child.stderr.on('data', (d) => { errors += d; });
  child.stdin.on('error', () => {}); // reported through the exit code
  const exit = new Promise<number | null>((done) => child.on('close', done));
  return {
    async write(jpeg) {
      if (child.exitCode !== null) throw new Error(`ffmpeg stopped: ${errors}`);
      if (child.stdin.write(jpeg)) return;
      const t0 = performance.now();
      await Promise.race([once(child.stdin, 'drain'), exit]);
      encoderWaitMs += performance.now() - t0;
    },
    async finish() {
      child.stdin.end();
      const code = await exit;
      if (code !== 0) throw new Error(`ffmpeg exit ${code}: ${errors}`);
    },
    kill: () => void child.kill(),
  };
}

function writeWav(file: string, pcm: Buffer, rate: number): void {
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write('WAVEfmt ', 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20); // PCM
  header.writeUInt16LE(2, 22); // stereo
  header.writeUInt32LE(rate, 24);
  header.writeUInt32LE(rate * 4, 28);
  header.writeUInt16LE(4, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(pcm.length, 40);
  writeFileSync(file, Buffer.concat([header, pcm]));
}

const clockText = (s: number): string => {
  const t = Math.round(s);
  return `${Math.floor(t / 3600)}:${String(Math.floor(t / 60) % 60).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
};

// ------------------------------------------------------------------------------------------------ run
process.chdir(ROOT);
if (!args.has('no-build')) await build({ logLevel: 'warn' });
if (!existsSync(join(ROOT, 'dist/index.html'))) fail('no dist/ build');

// resume only if the segments were made from the same build with the same settings
const hash = createHash('sha1').update(readFileSync('dist/index.html'));
for (const f of readdirSync('dist/assets').sort()) hash.update(f);
const manifest = JSON.stringify({ width, height, fps, from, to, samples, build: hash.digest('hex') });

mkdirSync(dirname(out), { recursive: true });
const parts = `${out}.parts`;
const manifestFile = join(parts, 'manifest.json');
if (args.has('resume') && existsSync(manifestFile)) {
  if (readFileSync(manifestFile, 'utf8') !== manifest) {
    fail(`cannot resume: ${parts} was made with other settings or another build. Run without --resume.`);
  }
} else {
  rmSync(parts, { recursive: true, force: true });
}
mkdirSync(parts, { recursive: true });
writeFileSync(manifestFile, manifest);

const server = await preview({
  preview: { port: 4188, strictPort: false, host: '127.0.0.1' },
  logLevel: 'error',
  plugins: [{
    name: 'frame-sink',
    configurePreviewServer(s) { s.middlewares.use('/__frame', receive); },
  }],
});
const url = server.resolvedUrls!.local[0].replace(/\/$/, '');
const browser = await chromium.launch({ channel: 'chromium', args: GPU_ARGS });

try {
  const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 });
  page.on('console', (m) => { if (m.type() === 'error') console.log(`\n[console] ${m.text()}`); });
  page.on('pageerror', (e) => console.log(`\n[pageerror] ${e.message}`));
  await page.goto(`${url}/?export=1`);
  await page.waitForFunction(() => window.__ready === true, undefined, { timeout: 180_000 });

  const info = await page.evaluate(() => {
    const canvas = document.querySelector<HTMLCanvasElement>('#film')!;
    const gl = canvas.getContext('webgl2')!;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    return {
      width: gl.drawingBufferWidth,
      height: gl.drawingBufferHeight,
      gpu: ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : 'unknown',
    };
  });
  console.log(`GPU: ${info.gpu}`);
  if (/swiftshader|llvmpipe|basic render/i.test(info.gpu)) console.log('WARNING: software rendering, this will be very slow');
  if (info.width !== width || info.height !== height) fail(`canvas is ${info.width}x${info.height}, wanted ${width}x${height}`);
  console.log(`${width}x${height} @ ${fps} fps, t ${from}-${to} s, ${totalFrames} frames, ${samples} sub-frames`);

  const perSegment = Math.round(SEGMENT_SECONDS * fps);
  const segments = Math.ceil(totalFrames / perSegment);
  const files: string[] = [];
  let done = 0; // frames finished, including skipped ones
  let rendered = 0; // frames rendered in this run
  let renderMs = 0;
  let jpegWaitMs = 0;
  let sendMs = 0;
  let lastPrint = 0;
  const started = performance.now();

  function progress(force: boolean): void {
    const now = performance.now();
    if (!force && now - lastPrint < 5000) return;
    lastPrint = now;
    const elapsed = (now - started) / 1000;
    const rate = rendered / elapsed;
    const eta = rate > 0 ? clockText((totalFrames - done) / rate) : '?';
    console.log(`frame ${done}/${totalFrames} (${((100 * done) / totalFrames).toFixed(1)}%)  ${rate.toFixed(2)} fps  elapsed ${clockText(elapsed)}  left ${eta}`);
  }

  for (let s = 0; s < segments; s++) {
    const start = firstFrame + s * perSegment;
    const count = Math.min(perSegment, totalFrames - s * perSegment);
    const file = join(parts, `seg_${String(s).padStart(3, '0')}.mp4`);
    files.push(file);
    if (existsSync(file) && Number(probe(file).video.nb_read_packets) === count) {
      done += count;
      console.log(`segment ${s + 1}/${segments}: already done`);
      continue;
    }
    const temp = file.replace(/\.mp4$/, '.tmp.mp4');
    const encoder = startEncoder(temp);
    sink = async (jpeg) => {
      await encoder.write(jpeg);
      done++;
      rendered++;
      progress(false);
    };
    try {
      const timing = await page.evaluate(async ({ start, count, fps, samples, depth }) => {
        const pending: Promise<Blob>[] = [];
        let next = start;
        let render = 0;
        let jpeg = 0;
        let send = 0;
        for (let i = 0; i < count; i++) {
          while (next < start + count && pending.length < depth) {
            const t0 = performance.now();
            pending.push(window.__exportFrame!(next++, fps, samples));
            render += performance.now() - t0;
          }
          const t1 = performance.now();
          const blob = await pending.shift()!;
          const t2 = performance.now();
          const reply = await fetch('/__frame', { method: 'POST', body: blob });
          if (!reply.ok) throw new Error(await reply.text());
          jpeg += t2 - t1;
          send += performance.now() - t2;
        }
        return { render, jpeg, send };
      }, { start, count, fps, samples, depth: IN_FLIGHT });
      renderMs += timing.render;
      jpegWaitMs += timing.jpeg;
      sendMs += timing.send;
      await encoder.finish();
    } catch (e) {
      encoder.kill();
      throw e;
    }
    renameSync(temp, file);
    progress(true);
  }

  if (rendered > 0) {
    const each = (ms: number): string => (ms / rendered).toFixed(1);
    const wall = performance.now() - started;
    console.log(`per frame: total ${each(wall)} ms; in page: render+readback ${each(renderMs)}, wait for JPEG ${each(jpegWaitMs)}, send ${each(sendMs)} ms (of which ffmpeg pipe full ${each(encoderWaitMs)} ms); JPEG ${(jpegBytes / rendered / 1e6).toFixed(2)} MB`);
  }

  console.log('rendering the score...');
  const t0 = performance.now();
  const rate = 48000;
  const pcm = Buffer.from(await page.evaluate((r) => window.__renderScore!(r), rate), 'base64');
  const wav = join(parts, 'score.wav');
  writeWav(wav, pcm, rate);
  console.log(`score: ${(pcm.length / 4 / rate).toFixed(3)} s in ${((performance.now() - t0) / 1000).toFixed(1)} s`);

  const list = join(parts, 'list.txt');
  writeFileSync(list, files.map((f) => `file '${basename(f)}'`).join('\n'));
  const seconds = totalFrames / fps;
  execFileSync(ffmpeg, [
    '-y', '-loglevel', 'error',
    '-f', 'concat', '-safe', '0', '-i', list,
    '-ss', String(firstFrame / fps), '-t', String(seconds), '-i', wav,
    '-map', '0:v', '-map', '1:a',
    '-c:v', 'copy', '-c:a', 'aac', '-b:a', '320k',
    '-movflags', '+faststart', out,
  ], { stdio: 'inherit' });

  const result = probe(out);
  const v = result.video;
  const [num, den] = v.r_frame_rate.split('/').map(Number);
  const problems: string[] = [];
  if (v.width !== width || v.height !== height) problems.push(`size ${v.width}x${v.height}`);
  if (Math.abs(num / den - fps) > 1e-3) problems.push(`rate ${v.r_frame_rate}`);
  if (Number(v.nb_read_packets) !== totalFrames) problems.push(`${v.nb_read_packets} frames, wanted ${totalFrames}`);
  if (Math.abs(Number(v.duration) - seconds) > 0.001) problems.push(`video lasts ${v.duration} s`);
  if (!result.audio) problems.push('no audio');
  else if (Math.abs(Number(result.audio.duration) - seconds) > 0.05) problems.push(`audio lasts ${result.audio.duration} s`);
  console.log(`ffprobe: ${v.width}x${v.height}, ${v.r_frame_rate} fps, ${v.nb_read_packets} frames, video ${Number(v.duration).toFixed(3)} s, audio ${result.audio ? `${result.audio.codec_name} ${result.audio.sample_rate} Hz ${Number(result.audio.duration).toFixed(3)} s` : 'none'}, ${(statSync(out).size / 1e6).toFixed(1)} MB`);
  if (problems.length) {
    console.error(`export: CHECK FAILED: ${problems.join('; ')}`);
    process.exitCode = 1;
  } else {
    if (!args.has('keep-parts')) rmSync(parts, { recursive: true, force: true });
    console.log(`done: ${out} in ${clockText((performance.now() - started) / 1000)}`);
  }
} finally {
  await browser.close();
  await server.close();
}
