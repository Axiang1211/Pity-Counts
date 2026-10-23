import { describe, expect, it } from 'vitest';
import { rec, testMeta } from './helpers';

describe('banner display attribution', () => {
  it('uses raw Genshin type for a loss instead of merging both character banners', () => {
    const info = testMeta('hk4e').bannerInfo(rec({ gachaType: '400', rank: 5, itemId: '10000003' }), 8);
    expect(info.banners.map(b => b.up5)).toEqual([['10000052']]);
    expect(info.concurrent).toBe(false);
  });
  it('does not invent an exact banner for merged spreadsheet losses', () => {
    const info = testMeta('hk4e').bannerInfo(rec({ gachaType: '301', source: 'excel', rank: 5, itemId: '10000003' }), 8);
    expect(info.banners).toHaveLength(2);
    expect(info.concurrent).toBe(true);
  });
  it('resolves a featured character even when an export merges character types', () => {
    const info = testMeta('hk4e').bannerInfo(rec({ gachaType: '301', source: 'excel', rank: 5, itemId: '10000052' }), 8);
    expect(info.banners.map(b => b.g)).toEqual(['400']);
    expect(info.concurrent).toBe(false);
  });
  it('marks regional schedule boundaries as approximate', () => {
    const info = testMeta('hk4e').bannerInfo(rec({ gachaType: '301', rank: 5, itemId: '10000002', time: '2024-01-21 13:00:00' }), -5);
    expect(info.banners[0]?.up5).toEqual(['10000002']);
    expect(info.approximate).toBe(true);
  });
  it('keeps both possible periods for a regional loss near a transition', () => {
    const info = testMeta('hk4e').bannerInfo(rec({ gachaType: '301', rank: 5, itemId: '10000003', time: '2024-01-21 08:00:00' }), 1);
    expect(info.concurrent).toBe(true);
    expect(info.approximate).toBe(true);
  });
  for (const game of ['hkrpg', 'nap'] as const) {
    it(`marks combined ${game} schedules as uncertain for losses`, () => {
      const meta = testMeta(game, { banners: [{ g: '11', s: '2024-01-01T00:00:00+08:00', e: '2024-02-01T00:00:00+08:00', up5: ['a', 'b'], up4: [] }] });
      expect(meta.bannerInfo(rec({ gachaType: '11', rank: 5, itemId: 'c' }), 8).concurrent).toBe(true);
      expect(meta.bannerInfo(rec({ gachaType: '11', rank: 5, itemId: 'a' }), 8).concurrent).toBe(false);
    });
  }
  it('leaves missing schedules empty', () => {
    expect(testMeta('hk4e').bannerInfo(rec({ gachaType: '301', time: '2030-01-01 00:00:00' }), 8).banners).toEqual([]);
  });
});
