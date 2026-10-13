import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { DEFAULT_GAMES } from '../src/core/games';
import { PROVIDERS } from '../src/core/providers';
import en from '../src/i18n/locales/en.json';
import zhCN from '../src/i18n/locales/zh-CN.json';
import zhTW from '../src/i18n/locales/zh-TW.json';

const locales = { 'zh-TW': zhTW, 'zh-CN': zhCN, en } as Record<string, Record<string, string>>;

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? sources(p) : /\.tsx?$/.test(f) ? [p] : [];
  });
}

describe('i18n dictionaries', () => {
  it('every locale has exactly the same keys', () => {
    const base = Object.keys(zhTW).sort();
    for (const [name, dict] of Object.entries(locales)) expect(Object.keys(dict).sort(), name).toEqual(base);
  });

  it('placeholders match across locales', () => {
    const ph = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join();
    for (const key of Object.keys(zhTW)) {
      for (const dict of Object.values(locales)) expect(ph(dict[key]!), key).toBe(ph(zhTW[key as keyof typeof zhTW]));
    }
  });

  it('every static key used in the UI exists', () => {
    const used = new Set<string>();
    for (const file of sources(join(dirname(fileURLToPath(import.meta.url)), '../src'))) {
      for (const m of readFileSync(file, 'utf8').matchAll(/\bt\('([a-zA-Z0-9.]+)'/g)) used.add(m[1]!);
    }
    for (const key of used) expect(zhTW, key).toHaveProperty([key]);
  });

  it('dynamic keys exist', () => {
    const keys = [
      ...Object.values(DEFAULT_GAMES).flatMap((g) => [g.nameKey, ...g.pools.map((p) => p.nameKey)]),
      ...PROVIDERS.map((p) => p.nameKey),
      ...['SSS', 'S', 'A', 'B', 'C', 'D'].map((x) => `luck.tier.${x}`),
      ...['won', 'lost', 'guaranteed'].map((x) => `pool.tag.${x}`),
      ...['dashboard', 'import', 'guide', 'settings', 'about', 'privacy', 'terms'].map((x) => `nav.${x}`),
      ...['no-url', 'no-authkey', 'unknown-game'].map((x) => `url.error.${x}`),
      ...['authkey-expired', 'authkey-invalid', 'too-frequent', 'network', 'proxy', 'unknown'].map((x) => `api.error.${x}`),
      ...['not-json', 'unknown-format', 'invalid'].map((x) => `uigf.error.${x}`),
      ...[1, 2, 3, 4, 5].flatMap((i) => [`guide.faq.q${i}`, `guide.faq.a${i}`]),
      'stale.warnTitle',
      'stale.dangerTitle',
    ];
    for (const key of keys) expect(zhTW, key).toHaveProperty([key]);
  });
});
