import { defineConfig } from 'vitest/config';
import preact from '@preact/preset-vite';

export default defineConfig({
  plugins: [preact()],
  build: {
    target: 'es2022',
    sourcemap: true,
  },
  server: {
    // `npm run dev` serves the UI only. To exercise /api/* locally, run
    // `npm run build && npm run preview` (wrangler pages dev) instead.
    proxy: {
      '/api': 'http://127.0.0.1:8788',
    },
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts', 'tests-functions/**/*.test.ts'],
  },
});
