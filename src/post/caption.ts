// Export only: the closing wish is DOM text on the page, so for the video it is drawn onto the frame here.
import { CONFIG } from '../config';
import { smoothstep } from '../core/ease';
import { parseNames } from '../ui/names';

const FAMILY = "'Anek Bangla Variable', sans-serif";

export async function loadCaptionFonts(): Promise<void> {
  const sample = `${CONFIG.wish} ${CONFIG.wishBn}`;
  await Promise.all([300, 400].map((w) => document.fonts.load(`${w} 40px ${FAMILY}`, sample)));
  await document.fonts.ready;
}

/** same fade timing and sizes as the page: wish line, Bangla wish, names */
export function drawCaption(ctx: CanvasRenderingContext2D, t: number, width: number, height: number): void {
  if (t < 59.2) return;
  const { to, from } = parseNames(location.hash, CONFIG);
  const vmin = Math.min(width, height) / 100;
  // sizes follow the stylesheet on a 1080p-wide viewing window
  const unit = Math.min(width, height) / 1080;
  const rem = 16 * unit;
  const size = (min: number, base: number, k: number, max: number): number =>
    Math.min(max * rem, Math.max(min * rem, base * rem + k * vmin));
  const lines = [
    { text: CONFIG.wish, weight: 300, px: size(1, 0.7, 1.4, 1.7), color: '#F6EBD3', delay: 0 },
    { text: CONFIG.wishBn, weight: 400, px: size(1.15, 0.8, 1.8, 2.1), color: '#F6EBD3', delay: 0.12 },
    { text: [to && `For ${to}`, from && `From ${from}`].filter(Boolean).join('     '), weight: 400, px: size(0.9, 0.7, 0.8, 1.2), color: '#F2B33D', delay: 0.24 },
  ].filter((l) => l.text);
  let y = height * 0.85 - lines.reduce((sum, l) => sum + l.px * 1.45, 0);
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.shadowColor = '#04050F';
  ctx.shadowBlur = 12 * unit;
  for (const l of lines) {
    ctx.globalAlpha = smoothstep(59.2 + l.delay, 59.75 + l.delay, t);
    ctx.font = `${l.weight} ${l.px}px ${FAMILY}`;
    ctx.fillStyle = l.color;
    ctx.fillText(l.text, width / 2, y, width * 0.84);
    y += l.px * 1.45;
  }
  ctx.restore();
}
