import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import {
  FARM_RULES,
  farmEpoch,
  farmPity,
  farmStats,
  fiveStarChance,
  fourPlusChance,
  groupBatches,
  mergeFarm,
  type FarmRecord,
} from '../src/core/farm';
import { deleteFarmPlayer, loadFarmPlayer, saveFarmPlayer } from '../src/core/farmStorage';

const r = (id: number, stars: number, pullNo5: number, pullNo4: number, batchId: string | null = null, time = '2026-10-17 12:00:00'): FarmRecord => ({
  id,
  time,
  stars,
  pullNo5,
  pullNo4,
  batchId,
  itemKey: `k${id}`,
  name: `item ${id}`,
  kind: null,
});
const NOW = Date.UTC(2026, 9, 18, 4, 0, 0);

describe('farm pity', () => {
  it('reads the counters from the newest record and resets on 5★ / 4★+', () => {
    expect(farmPity([r(3, 3, 12, 2), r(2, 4, 10, 4)], NOW)).toMatchObject({ five: 12, four: 2 });
    expect(farmPity([r(3, 5, 74, 3)], NOW)).toMatchObject({ five: 0, four: 0 });
    expect(farmPity([r(3, 4, 30, 6)], NOW)).toMatchObject({ five: 30, four: 0 });
  });

  it('is unknown with no pulls in the 90-day window, but remembers the last value', () => {
    expect(farmPity([], NOW)).toMatchObject({ five: null, four: null, lastKnown: null });
    const old = farmPity([r(1, 3, 40, 3, null, '2026-07-01 10:00:00')], NOW);
    expect(old).toMatchObject({ five: null, four: null, nextFive: null, lastKnown: { five: 40, four: 3 } });
  });

  it('models the published rates', () => {
    expect(fiveStarChance(1)).toBeCloseTo(0.006);
    expect(fiveStarChance(73)).toBeCloseTo(0.006);
    expect(fiveStarChance(74)).toBeCloseTo(0.066);
    expect(fiveStarChance(76)).toBeCloseTo(0.186);
    expect(fiveStarChance(89)).toBeCloseTo(0.966); // 0.6% + 16 × 6%
    expect(fiveStarChance(90)).toBe(1);
    expect(fourPlusChance(5, 3)).toBeCloseTo(0.057);
    expect(fourPlusChance(5, 10)).toBe(1);
    expect(farmPity([r(1, 3, 73, 9)], NOW)).toMatchObject({ nextFive: expect.closeTo(0.066, 5), nextFour: 1 });
  });

  it('treats farm times as GMT+8', () => {
    expect(farmEpoch('2026-10-18 08:00:00')).toBe(Date.UTC(2026, 9, 18, 0, 0, 0));
  });
});

describe('farm stats and history', () => {
  const records = mergeFarm(
    [r(5, 3, 3, 1, 'b2'), r(4, 5, 62, 2, 'b2'), r(3, 3, 61, 1, 'b2')],
    [r(2, 4, 60, 5, null), r(1, 5, 80, 4, null), r(4, 5, 62, 2, 'b2')],
  );

  it('merges newest first without duplicates', () => {
    expect(records.map((x) => x.id)).toEqual([5, 4, 3, 2, 1]);
  });

  it('adds up to the history', () => {
    const s = farmStats(records);
    expect(s).toMatchObject({ total: 5, coins: 5 * FARM_RULES.costPerPull, five: 2, four: 1, avgFive: 71 });
    expect(s.fiveList.map((f) => [f.record.id, f.pity])).toEqual([
      [4, 62],
      [1, 80],
    ]);
  });

  it('groups a multi-pull by batch id', () => {
    const units = groupBatches(records);
    expect(units.map((u) => (u.kind === 'batch' ? `batch:${u.records.length}` : `single:${u.record.id}`))).toEqual(['batch:3', 'single:2', 'single:1']);
  });
});

describe('farm storage', () => {
  it('keeps players apart and deletes everything for one', async () => {
    await saveFarmPlayer({ id: '1', records: [r(1, 3, 1, 1)], fetchedAt: 1 });
    await saveFarmPlayer({ id: '2', records: [], fetchedAt: null });
    expect((await loadFarmPlayer('1'))?.records).toHaveLength(1);
    await deleteFarmPlayer('1');
    expect(await loadFarmPlayer('1')).toBeUndefined();
    expect(await loadFarmPlayer('2')).toBeDefined();
  });
});
