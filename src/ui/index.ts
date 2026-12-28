import type { AppApi, UiHandle } from '../core/contracts';

/** Start screen, controls, end card. Built in Stage 2. */
export function createUI(app: AppApi): UiHandle {
  app.canvas.addEventListener('pointerdown', () => app.start(0), { once: true });
  return { update() {} };
}
