import { describe, expect, it } from 'vitest';
import { DEFAULT_GAMES } from '../src/core/games';
import { findHighlights } from '../src/core/highlights';
import { analysePool, compareId, sortRecords } from '../src/core/pity';
import { pulls, rec, testMeta } from './helpers';

const rule301 = DEFAULT_GAMES.hk4e.pools.find((p) => p.id === '301')!;
const rule200 = DEFAULT_GAMES.hk4e.pools.find((p) => p.id === '200')!;

describe('analysePool', () => {
  it('shares pity between 301 and 400 and tracks 50/50 + guarantee', () => {
    const meta = testMeta('hk4e');
    const records = [
      // Lose 50/50 to Jean at 75 (in banner 301 during Ayaka's run)
      ...pulls('301', 74, { rank: 5, itemId: '10000003', name: 'Jean' }, '2024-01-05 10:00:00'),
      // Guaranteed Raiden from the 400 banner at 30 — pity carried across 301/400
      ...pulls('400', 29, { rank: 5, itemId: '10000052', name: 'Raiden Shogun' }, '2024-01-06 10:00:00'),
      // Win 50/50 at 80 in the next banner (Raiden featured on 301)
      ...pulls('301', 79, { rank: 5, itemId: '10000052' }, '2024-01-25 10:00:00'),
      // 12 pulls of pity left, one 4★ among them
      ...pulls('301', 5, { rank: 4 }, '2024-01-26 10:00:00'),
      ...pulls('301', 5, {}, '2024-01-26 10:00:00'),
    ];
    const a = analysePool(rule301, sortRecords(records), meta, 8);
    expect(a.total).toBe(75 + 30 + 80 + 12);
    expect(a.fiveStars.map((f) => f.pity)).toEqual([75, 30, 80]);
    expect(a.fiveStars.map((f) => f.featured)).toEqual([false, true, true]);
    expect(a.fiveStars.map((f) => f.guaranteed)).toEqual([false, true, false]);
    expect(a.wins).toBe(1);
    expect(a.losses).toBe(1);
    expect(a.guaranteedHits).toBe(1);
    expect(a.pity).toBe(12);
    expect(a.pity4).toBe(6);
    expect(a.guaranteeNext).toBe(false);
    expect(a.avgPity).toBeCloseTo((75 + 30 + 80) / 3);
    expect(a.pullsPerFeatured).toBeCloseTo(185 / 2);
  });

  it('reports unknown guarantee when the banner schedule is missing', () => {
    const meta = testMeta('hk4e');
    const records = pulls('301', 9, { rank: 5, itemId: '10000003' }, '2030-01-01 00:00:00');
    const a = analysePool(rule301, records, meta, 8);
    expect(a.fiveStars[0]!.featured).toBeUndefined();
    expect(a.guaranteeNext).toBeNull();
  });

  it('does not track 50/50 for standard banners', () => {
    const a = analysePool(rule200, pulls('200', 3, { rank: 5, itemId: '10000003' }), testMeta('hk4e'), 8);
    expect(a.guaranteeNext).toBeNull();
    expect(a.fiveStars[0]!.featured).toBeUndefined();
    expect(a.pullsPerFeatured).toBeNull();
  });

  it('builds history rows with per-rarity pity, outcomes and kinds', () => {
    const meta = testMeta('hk4e', {
      items: {
        '10000003': { r: 5, t: 'character', n: { en: 'Jean' } },
        '10000052': { r: 5, t: 'character', n: { en: 'Raiden Shogun' } },
        '1402': { r: 4, t: 'character', n: { en: 'Fischl' } },
        '1403': { r: 4, t: 'character', n: { en: 'Xingqiu' } },
        '11401': { r: 4, t: 'weapon', n: { en: 'Favonius Sword' } },
      },
      banners: [
        { g: '301', s: '2024-01-01T06:00:00+08:00', e: '2024-01-21T14:59:59+08:00', up5: ['10000052'], up4: ['1402'] },
      ],
    });
    const t = '2024-01-05 10:00:00';
    const records = sortRecords([
      ...pulls('301', 8, { rank: 4, itemId: '11401', itemType: 'Weapon' }, t), // 4★ lost (weapon)
      ...pulls('301', 9, { rank: 4, itemId: '1403', itemType: 'Character' }, t), // 4★ guaranteed (off-banner char still counts)
      ...pulls('301', 2, { rank: 4, itemId: '1402', itemType: 'Character' }, t), // 4★ won
      ...pulls('301', 40, { rank: 5, itemId: '10000003', itemType: 'Character' }, t), // 5★ lost
    ]);
    const a = analysePool(rule301, records, meta, 8);
    const special = a.history.filter((h) => h.record.rank >= 4);
    expect(special.map((h) => [h.roll, h.pity, h.kind, h.outcome])).toEqual([
      [9, 9, 'weapon', 'lost'],
      [19, 10, 'character', 'guaranteed'],
      [22, 3, 'character', 'won'],
      [63, 63, 'character', 'lost'],
    ]);
    expect(a.history).toHaveLength(63);
    expect(a.history.filter((h) => h.record.rank === 3).every((h) => h.pity === 1 && h.outcome === 'none')).toBe(true);
    expect(a.four).toMatchObject({ count: 3, wins: 1, losses: 1, guaranteedHits: 1 });
    expect(a.four.characters).toEqual({ count: 2, avgPity: 6.5 });
    expect(a.four.weapons).toEqual({ count: 1, avgPity: 9 });
    expect(a.five).toMatchObject({ count: 1, avgPity: 63, wins: 0, losses: 1 });
    expect(a.guaranteeNext).toBe(true);
  });

  it('resets 4★ pity on a 5★', () => {
    const records = [...pulls('200', 4, { rank: 5, itemId: '10000003' }), ...pulls('200', 2, { rank: 4 })];
    const a = analysePool(rule200, records, testMeta('hk4e'), 8);
    expect(a.history.at(-1)!.pity).toBe(3);
    expect(a.history.at(-1)!.outcome).toBe('none');
  });

  it('lists the banners running at a pull', () => {
    const meta = testMeta('hk4e');
    const r = rec({ gachaType: '400', rank: 5, itemId: '10000052', time: '2024-01-10 12:00:00' });
    expect(meta.bannersAt(r, 8).flatMap((b) => b.up5).sort()).toEqual(['10000002', '10000052']);
    expect(meta.bannersAt({ ...r, time: '2030-01-01 00:00:00' }, 8)).toEqual([]);
  });

  it('accepts a featured pull just past a banner edge (global server timezones)', () => {
    const meta = testMeta('hk4e');
    // America server (UTC-5): 2024-01-21 03:00 local = 2024-01-21 16:00 UTC+8, between banners.
    const r = rec({ gachaType: '301', rank: 5, itemId: '10000002', time: '2024-01-21 03:00:00' });
    expect(meta.isFeatured(r, -5)).toBe(true);
  });
});

describe('ids & highlights', () => {
  it('compares 19-digit ids without precision loss', () => {
    expect(compareId('1700000000000000001', '1700000000000000002')).toBeLessThan(0);
    expect(compareId('999', '1000')).toBeLessThan(0);
  });

  it('finds double gold in a ten-pull and early 5★', () => {
    const t = '2024-01-05 10:00:00';
    const records = [
      ...pulls('301', 3, { rank: 5, itemId: '10000002' }, t),
      ...pulls('301', 4, { rank: 5, itemId: '10000003' }, t),
    ];
    const a = analysePool(rule301, sortRecords(records), testMeta('hk4e'), 8);
    const hl = findHighlights([a]);
    expect(hl.some((h) => h.type === 'double-gold')).toBe(true);
    expect(hl.filter((h) => h.type === 'early-gold')).toHaveLength(2);
  });
});

describe('item icons', () => {
  it('only serves Fandom thumbnails', () => {
    const meta = testMeta('hk4e', {
      items: {
        a: { r: 5, t: 'character', n: { en: 'A' }, i: 'https://static.wikia.nocookie.net/gensin-impact/images/a.png' },
        b: { r: 5, t: 'character', n: { en: 'B' }, i: 'javascript:alert(1)' },
      },
    });
    expect(meta.iconUrl('a')).toMatch(/^https:\/\/static\.wikia\.nocookie\.net\//);
    expect(meta.iconUrl('b')).toBeUndefined();
    expect(meta.iconUrl('')).toBeUndefined();
  });

  it('falls back to record.name when itemId was stored empty before a metadata update', () => {
    const meta = testMeta('hk4e', {
      items: {
        '10000140': {
          r: 5,
          t: 'character',
          n: { en: 'Vodyanitsa', 'zh-tw': '沃雅妮莎' },
          i: 'https://static.wikia.nocookie.net/gensin-impact/images/vodyanitsa.png',
        },
      },
      banners: [
        {
          g: '301',
          s: '2026-08-26T06:00:00+08:00',
          e: '2026-09-15T17:59:59+08:00',
          up5: ['10000140'],
          up4: [],
        },
      ],
    });
    const cachedRecord = rec({
      gachaType: '301',
      rank: 5,
      itemId: '',
      name: '沃雅妮莎',
      time: '2026-08-27 12:00:00',
    });
    expect(meta.iconUrl(cachedRecord.itemId, cachedRecord.name)).toBe(
      'https://static.wikia.nocookie.net/gensin-impact/images/vodyanitsa.png',
    );
    expect(meta.displayName(cachedRecord, 'en')).toBe('Vodyanitsa');
    expect(meta.isFeatured(cachedRecord, 8)).toBe(true);
  });
});

