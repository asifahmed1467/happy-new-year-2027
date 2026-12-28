# Project rules

- Full brief: `PROMPT.md`. State: `PROGRESS.md`, `DECISIONS.md`.
- The test for every visual choice: does it look like thread made of light?
- The film is a pure function of time. No `Math.random`, no per-frame state, no allocation while drawing; time comes only from `src/core/clock.ts`.
- Colours are linear in shaders. No `TODO`, no `any`, no console errors.
- Commands: `npm run dev`, `npm run build`, `npm test`, `npm run stills`, `npm run export`.
- Deploy only to the Vercel project `happy-new-year-2027`. Never `git push`.
