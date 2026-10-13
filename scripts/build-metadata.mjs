#!/usr/bin/env node
/**
 * Build public/metadata/*.json from the open-source HoYo.Gacha metadata (MIT License,
 * https://github.com/lgou2w/HoYo.Gacha). It contains item ids, rarities, localized names and
 * the full banner schedule (featured 5★/4★ per banner) for all three games.
 *
 *   node scripts/build-metadata.mjs                 # download from upstream
 *   node scripts/build-metadata.mjs path/to/GachaMetadata.json
 *   METADATA_SOURCE_URL=https://… node scripts/build-metadata.mjs
 *
 * Then `npm run metadata:publish` pushes the files to Cloudflare KV — no site redeploy needed.
 */
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'public', 'metadata');
const DEFAULT_SOURCE =
  'https://raw.githubusercontent.com/lgou2w/HoYo.Gacha/main/tauri/src/assets/GachaMetadata.json';

const BUSINESS = { 0: 'hk4e', 1: 'hkrpg', 2: 'nap' };
const RANK_OFFSET = { hk4e: 0, hkrpg: 0, nap: 1 };
const KIND = { Character: 'character', Weapon: 'weapon', Bangboo: 'bangboo' };
const LANGS = { 'zh-tw': 'zh-tw', 'zh-cn': 'zh-cn', 'en-us': 'en' };

async function loadSource() {
  const arg = process.argv[2];
  if (arg) return JSON.parse(await readFile(arg, 'utf8'));
  const url = process.env.METADATA_SOURCE_URL || DEFAULT_SOURCE;
  console.log(`Downloading ${url}`);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res.json();
}

function convert(business) {
  const game = BUSINESS[business.Id ?? business.Business];
  const items = {};
  for (const cat of business.Categories) {
    const kind = KIND[cat.Category];
    if (!kind) throw new Error(`${game}: unknown category ${cat.Category}`);
    cat.Entries.forEach(([id, rank], i) => {
      const names = {};
      for (const [src, dst] of Object.entries(LANGS)) {
        const name = cat.I18n[src]?.Entries?.[i];
        if (name) names[dst] = name;
      }
      const r = Math.min(5, Math.max(3, rank + RANK_OFFSET[game]));
      items[String(id)] = { r, t: kind, n: names };
    });
  }
  const banners = business.Banners.filter((b) => b.UpGolden.length || b.UpPurple.length)
    .map((b) => {
      const out = {
        g: String(b.GachaType),
        s: b.StartTime,
        e: b.EndTime,
        up5: b.UpGolden.map(String),
        up4: b.UpPurple.map(String),
      };
      if (b.Version) out.v = b.Version;
      return out;
    })
    .sort((a, b) => Date.parse(a.s) - Date.parse(b.s) || a.g.localeCompare(b.g));
  return { game, items, banners };
}

const stable = (value) => JSON.stringify(value);
const hash = (text) => createHash('sha256').update(text).digest('hex').slice(0, 12);

const source = await loadSource();
if (!Array.isArray(source)) throw new Error('Unexpected metadata shape (expected an array)');
await mkdir(OUT, { recursive: true });

const updatedAt = new Date().toISOString();
const manifest = { schema: 1, updatedAt, games: {} };
for (const business of source) {
  if (!(business.Id in BUSINESS)) continue;
  const { game, items, banners } = convert(business);
  // `updatedAt` is excluded from the hash so unchanged data keeps the same cache key.
  const body = { schema: 1, game, items, banners };
  const h = hash(stable(body));
  const file = `${game}.json`;
  await writeFile(join(OUT, file), stable({ ...body, updatedAt }) + '\n');
  manifest.games[game] = { file, hash: h, updatedAt };
  console.log(`${file}: ${Object.keys(items).length} items, ${banners.length} banners, hash ${h}`);
}
await writeFile(join(OUT, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
console.log('Wrote public/metadata/manifest.json');
