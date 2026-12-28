import { defineConfig } from 'vite';

export default defineConfig({
  build: { target: 'es2022' },
  // parallel agents edit files while others take screenshots
  server: { strictPort: true },
});
