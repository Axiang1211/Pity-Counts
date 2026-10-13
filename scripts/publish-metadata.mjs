#!/usr/bin/env node
/**
 * Upload public/metadata/*.json to the METADATA KV namespace so the live site picks up new
 * banners immediately, without a Pages redeploy.
 *
 * Requires `wrangler login` (or CLOUDFLARE_API_TOKEN). Uses the KV id from wrangler.toml, or
 * METADATA_KV_ID if set. Game files go first and the manifest last, so clients never see a
 * manifest pointing at a file that isn't there yet.
 */
import { spawnSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DIR = join(ROOT, 'public', 'metadata');
const manifest = JSON.parse(await readFile(join(DIR, 'manifest.json'), 'utf8'));
const files = [...Object.values(manifest.games).map((g) => g.file), 'manifest.json'];
const target = process.env.METADATA_KV_ID ? ['--namespace-id', process.env.METADATA_KV_ID] : ['--binding', 'METADATA'];

for (const file of files) {
  console.log(`→ ${file}`);
  const r = spawnSync('npx', ['wrangler', 'kv', 'key', 'put', file, '--path', join(DIR, file), ...target, '--remote'], {
    stdio: 'inherit',
    cwd: ROOT,
    shell: process.platform === 'win32',
  });
  if (r.status !== 0) process.exit(r.status ?? 1);
}
console.log('Metadata published.');
