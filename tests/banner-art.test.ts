import { describe, expect, it } from 'vitest';
import { type BannerPart, matchBannerArt, parseBannerList, parseBannerPage } from '../scripts/banner-art.mjs';
import { rec, testMeta } from './helpers';

const slug = (s: string) => s.replace(/ /g, '_');
const art = (name: string, date: string, eager = false) => {
  const key = `${slug(name)}_${date}.png`;
  const url = `https://static.wikia.nocookie.net/gensin-impact/images/a/aa/${key}/revision/latest/scale-to-width-down/250?cb=1`;
  const img = eager
    ? `<img alt="x" src="${url}" data-image-key="${key}" />`
    : `<img alt="x" src="data:image/gif;base64,AA" data-image-key="${key}" data-src="${url}" />`;
  return `<div><span typeof="mw:File"><a href="/wiki/${slug(name)}/${date}" title="${name}/${date}">${img}</a></span><br /><a href="/wiki/${slug(name)}/${date}" title="${name}/${date}">${name.replace(/\/.*/, '')}</a></div>`;
};
const noArt = (name: string, date: string) =>
  `<div><span typeof="mw:Error mw:File"><a href="/wiki/Special:Upload" class="new" title="File:${name} ${date}.png">x</a></span><br /><a href="/wiki/${slug(name)}/${date}" title="${name}/${date}">${name}</a></div>`;

const page = (start: string, pool: string, type2 = '') =>
  `{{Wish\n|time_start = ${start}\n|time_end = 2024-01-21 14:59:59\n${type2}}}\n==Item Pool==\n{{Wish Pool\n${pool}\n|character_4_F = Bennett\n}}`;

describe('banner list page', () => {
  const html = art('Ballad in Goblets', '2024-01-01', true) + art('Reign of Serenity', '2024-01-01') + art('Bygone Reminiscence', '2024-01-01 2') + noArt('Ad Astra Nova', '2026-07-15');

  it('reads titles and 640 px art from eager and lazy images, and keeps banners without art', () => {
    const list = parseBannerList(html);
    expect(list.map((e) => [e.title, e.name, e.date])).toEqual([
      ['Ballad in Goblets/2024-01-01', 'Ballad in Goblets', '2024-01-01'],
      ['Reign of Serenity/2024-01-01', 'Reign of Serenity', '2024-01-01'],
      ['Bygone Reminiscence/2024-01-01 2', 'Bygone Reminiscence', '2024-01-01'],
      ['Ad Astra Nova/2026-07-15', 'Ad Astra Nova', '2026-07-15'],
    ]);
    expect(list[0]!.image).toContain('/scale-to-width-down/640');
    expect(list[1]!.image).toContain('Reign_of_Serenity_2024-01-01.png');
    expect(list[3]!.image).toBeUndefined();
  });
});

describe('banner page', () => {
  it('reads the period, featured 5★ and the Wish-2 flag', () => {
    const p = parseBannerPage(page('2024-01-01 06:00:00', '|character_5_F = Raiden Shogun', '|type2 = Character Event-2\n'));
    expect(p).toEqual({ start: '2024-01-01 06:00:00', end: '2024-01-21 14:59:59', five: ['Raiden Shogun'], wish2: true });
    expect(parseBannerPage(page('2024-01-01 06:00:00', '|weapon_5_F = Engulfing Lightning; Elegy for the End')).five).toEqual([
      'Engulfing Lightning',
      'Elegy for the End',
    ]);
  });

  it('falls back to every selectable 5★ on chronicled wishes', () => {
    const p = parseBannerPage(page('2024-01-01 06:00:00', '|character_5 = Varesa; Chasca\n|weapon_5 = Vivid Notions'));
    expect(p.five).toEqual(['Varesa', 'Chasca', 'Vivid Notions']);
    expect(p.wish2).toBe(false);
  });
});

describe('matching wiki banners onto the schedule', () => {
  const items = {
    '1': { n: { en: 'Venti' } },
    '2': { n: { en: 'Raiden Shogun' } },
    '3': { n: { en: 'Engulfing Lightning' } },
    '4': { n: { en: 'Elegy for the End' } },
  };
  const row = (name: string, five: string[], wish2 = false) => ({
    title: `${name}/2024-01-01`,
    name,
    date: '2024-01-01',
    image: `https://static.wikia.nocookie.net/x/${slug(name)}.png` as string | undefined,
    start: '2024-01-01 06:00:00',
    end: '2024-01-21 14:59:59',
    five,
    wish2,
  });
  type B = { g: string; s: string; up5: string[]; n?: string; img?: string; parts?: BannerPart[] };

  it('gives each Genshin banner its own art, using the Wish-2 flag for gacha_type 400', () => {
    const rows = [row('Ballad in Goblets', ['Venti']), row('Reign of Serenity', ['Raiden Shogun'], true), row('Epitome Invocation', ['Engulfing Lightning', 'Elegy for the End'])];
    const banners: B[] = [
      { g: '301', s: '2024-01-01T06:00:00+08:00', up5: ['1'] },
      { g: '400', s: '2024-01-01T06:00:00+08:00', up5: ['2'] },
      { g: '302', s: '2024-01-01T06:00:00+08:00', up5: ['3', '4'] },
      { g: '301', s: '2025-06-01T06:00:00+08:00', up5: ['1'] }, // not on the wiki yet
    ];
    expect(matchBannerArt(banners, items, rows)).toBe(3);
    expect(banners.map((b) => b.n)).toEqual(['Ballad in Goblets', 'Reign of Serenity', 'Epitome Invocation', undefined]);
    expect(banners[1]!.img).toContain('Reign_of_Serenity');
  });

  it('splits a combined Star Rail entry into one part per wiki banner', () => {
    const rows = [row('Ballad in Goblets', ['Venti']), { ...row('Reign of Serenity', ['Raiden Shogun']), image: undefined }];
    const banners: B[] = [{ g: '11', s: '2024-01-01T12:00:00+08:00', up5: ['1', '2'] }];
    expect(matchBannerArt(banners, items, rows)).toBe(1);
    expect(banners[0]!.n).toBeUndefined();
    expect(banners[0]!.parts).toEqual([
      { n: 'Ballad in Goblets', img: 'https://static.wikia.nocookie.net/x/Ballad_in_Goblets.png', up5: ['1'] },
      { n: 'Reign of Serenity', up5: ['2'] },
    ]);
  });
});

describe('showing the banner of a pull', () => {
  it('trusts the 301/400 split of a spreadsheet that tags Wish 2', () => {
    const loss = rec({ gachaType: '301', source: 'excel', rank: 5, itemId: '10000003' });
    expect(testMeta('hk4e').bannerInfo(loss, 8).concurrent).toBe(true); // unknown source: both
    const info = testMeta('hk4e').bannerInfo(loss, 8, { trustType: true });
    expect(info.banners.map((b) => b.g)).toEqual(['301']);
    expect(info.concurrent).toBe(false);
  });

  const img = (s: string) => `https://static.wikia.nocookie.net/x/${s}.png`;
  const hsr = () =>
    testMeta('hkrpg', {
      items: {
        '1': { r: 5, t: 'character', n: { en: 'Acheron' } },
        '2': { r: 5, t: 'character', n: { en: 'Aventurine' } },
        '3': { r: 5, t: 'character', n: { en: 'Himeko' } },
        '9': { r: 5, t: 'character', n: { en: 'Welt' } },
      },
      banners: [
        {
          g: '11',
          s: '2024-01-01T12:00:00+08:00',
          e: '2024-01-21T14:59:59+08:00',
          up5: ['1', '2', '3'],
          up4: [],
          img: img('a'),
          parts: [
            { n: 'Banner A', img: img('a'), up5: ['1'] },
            { n: 'Banner B', img: img('b'), up5: ['2'] },
          ],
        },
      ],
    });

  it('shows only the Star Rail banner whose featured 5★ was pulled', () => {
    const info = hsr().bannerInfo(rec({ gachaType: '11', rank: 5, itemId: '2', time: '2024-01-05 12:00:00' }), 8);
    expect(info.banners.map((b) => [b.n, b.img, b.up5])).toEqual([['Banner B', img('b'), ['2']]]);
    expect(info.concurrent).toBe(false);
  });

  it('lists every concurrent banner for a lost 50/50, plus featured 5★ the wiki has no banner for', () => {
    const info = hsr().bannerInfo(rec({ gachaType: '11', rank: 5, itemId: '9', time: '2024-01-05 12:00:00' }), 8);
    expect(info.banners.map((b) => [b.n, b.up5])).toEqual([
      ['Banner A', ['1']],
      ['Banner B', ['2']],
      [undefined, ['3']],
    ]);
    expect(info.banners[2]!.img).toBeUndefined();
    expect(info.concurrent).toBe(true);
  });
});
