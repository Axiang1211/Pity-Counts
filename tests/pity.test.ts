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
});
