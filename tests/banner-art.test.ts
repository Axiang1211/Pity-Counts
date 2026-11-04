import { describe, expect, it } from 'vitest';
import { matchBannerArt, parseWishHistory } from '../scripts/banner-art.mjs';
import { rec, testMeta } from './helpers';

const card = (q: number, name: string) =>
  `<div class="card-container"><span class="card-image-container card-quality-${q}"></span><span class="card-caption"> <a href="/wiki/${name}" title="${name}">${name}</a></span></div>`;
const row = (name: string, date: string, five: string[], eager = false) => {
  const key = `${name.replace(/ /g, '_')}_${date}.png`;
  const url = `https://static.wikia.nocookie.net/gensin-impact/images/a/aa/${key}/revision/latest/scale-to-width-down/200?cb=1`;
  const img = eager ? `<img alt="x" src="${url}" data-image-key="${key}" />` : `<img alt="x" src="data:image/gif;base64,AA" data-image-key="${key}" data-src="${url}" />`;
  return `<tr><td>${img}<a href="/wiki/${name.replace(/ /g, '_')}/${date}" title="${name}/${date}">${name}</a></td><td>${five.map((n) => card(5, n)).join('')}${card(4, 'Bennett')}</td><td data-sort-value="${date} 14:59:59${date} 06:00:00">x</td></tr>`;
};

describe('banner art from the Genshin wiki', () => {
  const html = `<table><tr><th>Wish</th></tr>${row('Ballad in Goblets', '2024-01-01', ['Venti'], true)}${row('Reign of Serenity', '2024-01-01', ['Raiden Shogun'])}${row('Epitome Invocation', '2024-01-01', ['Engulfing Lightning', 'Elegy for the End'])}</table>`;

  it('parses name, period, featured 5★ and the 640 px image (eager and lazy images)', () => {
    const rows = parseWishHistory(html);
    expect(rows.map((r) => [r.name, r.start, r.five])).toEqual([
      ['Ballad in Goblets', '2024-01-01 06:00:00', ['Venti']],
      ['Reign of Serenity', '2024-01-01 06:00:00', ['Raiden Shogun']],
      ['Epitome Invocation', '2024-01-01 06:00:00', ['Engulfing Lightning', 'Elegy for the End']],
    ]);
    expect(rows[0]!.image).toContain('/scale-to-width-down/640');
  });

  it('gives each concurrent banner its own art by featured 5★', () => {
    const items = { '1': { n: { en: 'Venti' } }, '2': { n: { en: 'Raiden Shogun' } }, '3': { n: { en: 'Engulfing Lightning' } }, '4': { n: { en: 'Elegy for the End' } } };
    const banners = [
      { g: '301', s: '2024-01-01T06:00:00+08:00', up5: ['1'] },
      { g: '400', s: '2024-01-01T06:00:00+08:00', up5: ['2'] },
      { g: '302', s: '2024-01-01T06:00:00+08:00', up5: ['3', '4'] },
      { g: '301', s: '2025-06-01T06:00:00+08:00', up5: ['1'] }, // not on the wiki yet
    ] as Array<{ g: string; s: string; up5: string[]; n?: string; img?: string }>;
    expect(matchBannerArt(banners, items, parseWishHistory(html))).toBe(3);
    expect(banners.map((b) => b.n)).toEqual(['Ballad in Goblets', 'Reign of Serenity', 'Epitome Invocation', undefined]);
  });
});

describe('telling concurrent Genshin character banners apart', () => {
  it('trusts the 301/400 split of a spreadsheet that tags Wish 2', () => {
    const loss = rec({ gachaType: '301', source: 'excel', rank: 5, itemId: '10000003' });
    expect(testMeta('hk4e').bannerInfo(loss, 8).concurrent).toBe(true); // unknown source: both
    const info = testMeta('hk4e').bannerInfo(loss, 8, { trustType: true });
    expect(info.banners.map((b) => b.g)).toEqual(['301']);
    expect(info.concurrent).toBe(false);
  });
});
