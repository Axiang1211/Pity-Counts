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
 * Item icons: thumbnail URLs are resolved from the Fandom wikis (Genshin / Star Rail / ZZZ) by
 * file-name convention and confirmed through the MediaWiki API; unresolved items keep no icon and
 * the UI shows a placeholder. Characters also get full-body artwork (`a`, used as the share
 * image background) the same way. Set SKIP_ICONS=1 to skip (previous URLs are kept either way).
 *
 * Then `npm run metadata:publish` pushes the files to Cloudflare KV — no site redeploy needed.
 */
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { matchBannerArt, parseBannerList, parseBannerPage } from './banner-art.mjs';
import { mergeExtra } from './metadata-extra.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'public', 'metadata');
const DEFAULT_SOURCE =
  'https://raw.githubusercontent.com/lgou2w/HoYo.Gacha/develop-v1.3/tauri/src/assets/GachaMetadata.json';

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

// --- Fandom icons --------------------------------------------------------------------------
const WIKI = { hk4e: 'genshin-impact', hkrpg: 'honkai-star-rail', nap: 'zenless-zone-zero' };
const ICON_FILE = {
  hk4e: { character: (n) => `${n} Icon.png`, weapon: (n) => `Weapon ${n}.png` },
  hkrpg: { character: (n) => `Character ${n} Icon.png`, weapon: (n) => `Light Cone ${n} Icon.png` },
  nap: { character: (n) => `Agent ${n} Icon.png`, weapon: (n) => `W-Engine ${n} Icon.png`, bangboo: (n) => `Bangboo ${n} Icon.png` },
};
const ICON_WIDTH = 128;
/** Full-body character art (transparent PNG cut-outs), drawn behind the share image. */
const ART_FILE = {
  hk4e: (n) => `Character ${n} Full Wish.png`,
  hkrpg: (n) => `Character ${n} Splash Art.png`,
  nap: (n) => `Agent ${n} Portrait.png`,
};
/** Art files that don't follow the convention (both Travelers are called "Traveler"). */
const ART_TITLE = {
  hk4e: {
    10000005: 'Character Aether As Heaven and Earth Are Made Anew Full Wish.png',
    10000007: 'Character Lumine As Heaven and Earth Are Made Anew Full Wish.png',
  },
};
const ART_WIDTH = 1280;

function cleanWikiName(name) {
  return name.replace(/\[/g, '(').replace(/\]/g, ')').replace(/[{}|#<>]/g, '');
}

async function readPrevious(game) {
  try {
    return JSON.parse(await readFile(join(OUT, `${game}.json`), 'utf8'));
  } catch {
    return undefined;
  }
}

/** Resolve article redirects (e.g. ZZZ short agent name "Velina" → "Velina Airgid"). */
async function resolveRedirects(game, names) {
  const redirected = new Map();
  for (let i = 0; i < names.length; i += 50) {
    const batch = names.slice(i, i + 50);
    const url = new URL(`https://${WIKI[game]}.fandom.com/api.php`);
    url.search = new URLSearchParams({
      action: 'query',
      format: 'json',
      redirects: '1',
      titles: batch.join('|'),
    }).toString();
    const res = await fetch(url, { headers: { 'user-agent': 'pity-counts-metadata/1.0 (+https://www.pitycounts.app.dreamsworld.top)' } });
    if (!res.ok) continue;
    const body = await res.json();
    const norm = new Map((body.query?.normalized ?? []).map((n) => [n.to, n.from]));
    for (const r of body.query?.redirects ?? []) {
      const from = norm.get(r.from) ?? r.from;
      redirected.set(from, r.to);
    }
  }
  return redirected;
}

/** Ask the wiki which of these File: titles exist; returns title → 128px thumbnail URL. */
async function lookupIcons(game, titles, width = ICON_WIDTH) {
  const found = new Map();
  for (let i = 0; i < titles.length; i += 50) {
    const batch = titles.slice(i, i + 50);
    const url = new URL(`https://${WIKI[game]}.fandom.com/api.php`);
    url.search = new URLSearchParams({
      action: 'query',
      format: 'json',
      redirects: '1',
      prop: 'imageinfo',
      iiprop: 'url',
      iiurlwidth: String(width),
      titles: batch.map((t) => `File:${t}`).join('|'),
    }).toString();
    const res = await fetch(url, { headers: { 'user-agent': 'pity-counts-metadata/1.0 (+https://www.pitycounts.app.dreamsworld.top)' } });
    if (!res.ok) throw new Error(`${WIKI[game]}: HTTP ${res.status}`);
    const body = await res.json();
    const norm = new Map((body.query?.normalized ?? []).map((n) => [n.to, n.from]));
    const redir = new Map((body.query?.redirects ?? []).map((r) => [r.to, norm.get(r.from) ?? r.from]));
    for (const page of Object.values(body.query?.pages ?? {})) {
      const info = page.imageinfo?.[0];
      if (!info) continue;
      const rawTitle = redir.get(page.title) ?? norm.get(page.title) ?? page.title;
      const requested = rawTitle.replace(/^File:/, '');
      found.set(requested, info.thumburl ?? info.url);
    }
  }
  return found;
}

async function attachIcons(game, items) {
  const previous = (await readPrevious(game))?.items ?? {};
  for (const [id, item] of Object.entries(items)) if (previous[id]?.i) item.i = previous[id].i;
  if (process.env.SKIP_ICONS) return;
  const wanted = new Map(); // file title → item ids
  for (const [id, item] of Object.entries(items)) {
    const make = ICON_FILE[game][item.t];
    const name = item.n.en;
    // Character files can move or be replaced. Refresh their URLs on each sync,
    // keeping the last known URL if neither lookup succeeds.
    if (!make || !name || name === '{NICKNAME}' || (item.i && item.t !== 'character')) continue;
    const title = make(cleanWikiName(name));
    wanted.set(title, [...(wanted.get(title) ?? []), id]);
  }
  if (!wanted.size) return;
  try {
    const found = await lookupIcons(game, [...wanted.keys()]);
    for (const [title, url] of found) for (const id of wanted.get(title) ?? []) items[id].i = url;

    // Second pass: resolve article redirects for any still-missing items (e.g. ZZZ short agent names).
    const missingIds = [...wanted].flatMap(([title, ids]) => (found.has(title) ? [] : ids));
    if (missingIds.length) {
      const redirects = await resolveRedirects(game, missingIds.map((id) => cleanWikiName(items[id].n.en)));
      const retryWanted = new Map();
      for (const id of missingIds) {
        const item = items[id];
        const make = ICON_FILE[game][item.t];
        const full = redirects.get(cleanWikiName(item.n.en));
        if (!make || !full) continue;
        const title = make(cleanWikiName(full));
        retryWanted.set(title, [...(retryWanted.get(title) ?? []), id]);
      }
      if (retryWanted.size) {
        const retryFound = await lookupIcons(game, [...retryWanted.keys()]);
        for (const [title, url] of retryFound) for (const id of retryWanted.get(title) ?? []) items[id].i = url;
      }
    }
  } catch (err) {
    console.warn(`  icons: ${err.message} (keeping previous URLs)`);
  }
}

async function attachArt(game, items) {
  const previous = (await readPrevious(game))?.items ?? {};
  for (const [id, item] of Object.entries(items)) if (previous[id]?.a) item.a = previous[id].a;
  if (process.env.SKIP_ICONS) return;
  const wanted = new Map(); // file title → item ids
  for (const [id, item] of Object.entries(items)) {
    const name = item.n.en;
    if (item.t !== 'character' || item.a || !name || name === '{NICKNAME}') continue;
    const title = ART_TITLE[game]?.[id] ?? ART_FILE[game](cleanWikiName(name));
    wanted.set(title, [...(wanted.get(title) ?? []), id]);
  }
  if (!wanted.size) return;
  try {
    const found = await lookupIcons(game, [...wanted.keys()], ART_WIDTH);
    for (const [title, url] of found) for (const id of wanted.get(title) ?? []) items[id].a = url;
    // ZZZ lists agents by short name ("Velina" → "Velina Airgid"): follow article redirects.
    const missing = Object.keys(items).filter((id) => items[id].t === 'character' && !items[id].a && items[id].n.en && items[id].n.en !== '{NICKNAME}');
    if (!missing.length) return;
    const redirects = await resolveRedirects(game, missing.map((id) => cleanWikiName(items[id].n.en)));
    const retry = new Map();
    for (const id of missing) {
      const full = redirects.get(cleanWikiName(items[id].n.en));
      if (full) retry.set(ART_FILE[game](cleanWikiName(full)), [...(retry.get(ART_FILE[game](cleanWikiName(full))) ?? []), id]);
    }
    if (retry.size) {
      const again = await lookupIcons(game, [...retry.keys()], ART_WIDTH);
      for (const [title, url] of again) for (const id of retry.get(title) ?? []) items[id].a = url;
    }
  } catch (err) {
    console.warn(`  art: ${err.message} (keeping previous URLs)`);
  }
}

// --- Banner names & images (Genshin, Star Rail) ------------------------------------------------
// Banner list page → page titles and key art; banner pages → exact period and featured 5★.
// See scripts/banner-art.mjs. The ZZZ wiki has no banner list page.
const BANNER_LIST_PAGE = { hk4e: 'Wish/List', hkrpg: 'Warp/List' };
const WIKI_UA = { 'user-agent': 'pity-counts-metadata/1.0 (+https://www.pitycounts.app.dreamsworld.top)' };

async function wikiApi(game, params) {
  const url = new URL(`https://${WIKI[game]}.fandom.com/api.php`);
  url.search = new URLSearchParams({ format: 'json', formatversion: '2', ...params }).toString();
  const res = await fetch(url, { headers: WIKI_UA });
  if (!res.ok) throw new Error(`${WIKI[game]}: HTTP ${res.status}`);
  return res.json();
}

async function attachBannerArt(game, banners, items) {
  const key = (b) => `${b.g}|${b.s}|${b.up5.join(',')}`;
  const previous = new Map(((await readPrevious(game))?.banners ?? []).map((b) => [key(b), b]));
  for (const b of banners) {
    const old = previous.get(key(b));
    for (const f of ['n', 'img', 'parts']) if (old?.[f]) b[f] = old[f];
  }
  if (process.env.SKIP_ICONS || !BANNER_LIST_PAGE[game]) return;
  try {
    const list = await wikiApi(game, { action: 'parse', page: BANNER_LIST_PAGE[game], prop: 'text' });
    if (list.error) throw new Error(list.error.info);
    const entries = parseBannerList(list.parse.text);
    const rows = [];
    for (let i = 0; i < entries.length; i += 50) {
      const batch = entries.slice(i, i + 50);
      const body = await wikiApi(game, {
        action: 'query',
        prop: 'revisions',
        rvprop: 'content',
        rvslots: 'main',
        redirects: '1',
        titles: batch.map((e) => e.title).join('|'),
      });
      const byTitle = new Map((body.query?.pages ?? []).map((pg) => [pg.title, pg.revisions?.[0]?.slots?.main?.content ?? '']));
      for (const e of batch) {
        const text = byTitle.get(e.title);
        if (text) rows.push({ ...e, ...parseBannerPage(text) });
      }
    }
    const n = matchBannerArt(banners, items, rows);
    console.log(`  banner art: ${entries.length} wiki banners, ${rows.length} pages read, ${n} schedule entries matched`);
  } catch (err) {
    console.warn(`  banner art: ${err.message} (keeping previous)`);
  }
}

const stable = (value) => JSON.stringify(value);
const hash = (text) => createHash('sha256').update(text).digest('hex').slice(0, 12);

const source = await loadSource();
if (!Array.isArray(source)) throw new Error('Unexpected metadata shape (expected an array)');
await mkdir(OUT, { recursive: true });

const extra = JSON.parse(await readFile(join(ROOT, 'scripts', 'metadata-extra.json'), 'utf8'));

const updatedAt = new Date().toISOString();
const manifest = { schema: 1, updatedAt, games: {} };
for (const business of source) {
  if (!(business.Id in BUSINESS)) continue;
  const { game, items, banners } = convert(business);
  const added = mergeExtra(items, banners, extra[game]);
  if (added.items || added.banners) console.log(`  ${game}: ${added.items} items and ${added.banners} banners from metadata-extra.json (not upstream yet)`);
  await attachIcons(game, items);
  await attachArt(game, items);
  await attachBannerArt(game, banners, items);
  const withIcon = Object.values(items).filter((x) => x.i).length;
  // `updatedAt` is excluded from the hash so unchanged data keeps the same cache key.
  const body = { schema: 1, game, items, banners };
  const h = hash(stable(body));
  const file = `${game}.json`;
  await writeFile(join(OUT, file), stable({ ...body, updatedAt }) + '\n');
  manifest.games[game] = { file, hash: h, updatedAt };
  console.log(`${file}: ${Object.keys(items).length} items (${withIcon} with icons), ${banners.length} banners, hash ${h}`);
}
await writeFile(join(OUT, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
console.log('Wrote public/metadata/manifest.json');
