#!/usr/bin/env node
/**
 * Upload public/metadata/*.json to the METADATA KV namespace so the live site picks up new
 * banners immediately, without a Pages redeploy.
 *
 * Optional: without KV the site serves the bundled /metadata/ files, and committing refreshed
 * files (the daily GitHub Action does this) triggers an automatic Pages rebuild instead.
 *
 * Requires CLOUDFLARE_API_TOKEN (or `wrangler login`) and METADATA_KV_ID. Game files go first
 * and the manifest last, so clients never see a manifest pointing at a file that isn't there yet.
 */
import { spawnSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DIR = join(ROOT, 'public', 'metadata');
const manifest = JSON.parse(await readFile(join(DIR, 'manifest.json'), 'utf8'));
const files = [...Object.values(manifest.games).map((g) => g.file), 'manifest.json'];
const kvId = process.env.METADATA_KV_ID;
if (!kvId) {
  console.error('Set METADATA_KV_ID to the id of the KV namespace bound as METADATA.');
  process.exit(1);
}
const target = ['--namespace-id', kvId];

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
