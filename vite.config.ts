import { defineConfig, type Plugin } from 'vitest/config';
import preact from '@preact/preset-vite';

/**
 * Every build gets its own id: it is baked into the bundle (`__APP_VERSION__`) and written to
 * dist/version.json. The page compares the two on open (src/core/version-check.ts) and reloads
 * once when the server has a newer build, so nobody keeps running a cached old version.
 */
const sha = (process.env.WORKERS_CI_COMMIT_SHA || process.env.CF_PAGES_COMMIT_SHA || process.env.GITHUB_SHA || '').slice(0, 7);
const APP_VERSION = [Date.now().toString(36), sha].filter(Boolean).join('-');

function versionFile(): Plugin {
  return {
    name: 'pity-counts:version-file',
    apply: 'build',
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ version: APP_VERSION }) + '\n' });
    },
  };
}

export default defineConfig(({ command }) => ({
  plugins: [preact(), versionFile()],
  define: {
    __APP_VERSION__: JSON.stringify(command === 'build' ? APP_VERSION : 'dev'),
  },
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
}));
