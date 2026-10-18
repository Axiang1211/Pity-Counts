import { describe, expect, it } from 'vitest';
import { monthlyPulls, niceMax } from '../src/core/monthly';

describe('monthly pulls', () => {
  it('buckets by month and rarity and fills empty months', () => {
    const rec = (time: string, rank: 3 | 4 | 5) => ({ time, rank });
    const out = monthlyPulls([rec('2025-11-30 23:59:59', 3), rec('2026-01-01 00:00:00', 5), rec('2026-01-15 10:00:00', 4), rec('2026-01-15 10:00:00', 3)]);
    expect(out.map((b) => [b.month, b.r3, b.r4, b.r5, b.total])).toEqual([
      ['2025-11', 1, 0, 0, 1],
      ['2025-12', 0, 0, 0, 0],
      ['2026-01', 1, 1, 1, 3],
    ]);
    expect(monthlyPulls([])).toEqual([]);
  });

  it('rounds the axis to 1/2/5 steps', () => {
    expect([0, 1, 3, 7, 12, 180, 230, 999].map(niceMax)).toEqual([1, 1, 5, 10, 20, 200, 500, 1000]);
  });
});
