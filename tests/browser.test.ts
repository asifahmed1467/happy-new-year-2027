// All browser tests run from this one file, so they share one build and one server on port 5186
// and run one after another. `npm test` runs everything.
import { afterAll, beforeAll, describe, vi } from 'vitest';
import { engineTests } from './browser/engines';
import { filmTests } from './browser/film';
import { setup, teardown } from './browser/harness';
import { safetyTests } from './browser/safety';
import { uiTests } from './browser/ui';

vi.setConfig({ testTimeout: 180_000, hookTimeout: 120_000 });

describe('in the browser', () => {
  beforeAll(setup);
  afterAll(teardown);
  filmTests();
  safetyTests();
  uiTests();
  engineTests();
});
