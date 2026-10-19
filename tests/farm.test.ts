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

describe('farm records in the Google Drive backup', () => {
  const player = (id: string, ids: number[], updatedAt = 1) => ({ id, records: ids.map((n) => r(n, 3, 1, 1)), fetchedAt: 10, updatedAt });

  it('merges a backed-up player into the local one by record id', async () => {
    const { mergeFarmPlayer } = await import('../src/core/farmStorage');
    expect(mergeFarmPlayer(undefined, player('1', [1, 2]))).toMatchObject({ added: 2 });
    const merged = mergeFarmPlayer(player('1', [2, 3]), player('1', [1, 2]));
    expect(merged.added).toBe(1);
    expect(merged.player.records.map((x) => x.id)).toEqual([3, 2, 1]);
    expect(mergeFarmPlayer(player('1', [1, 2], 5), player('1', [1])).player.updatedAt).toBe(5); // nothing new: keeps its timestamp
  });

  it('counts farm players in the backup payload, its counts and the local snapshot', async () => {
    const { backupCounts, backupJson } = await import('../src/core/drive');
    const { localSnapshot } = await import('../src/core/sync');
    const farm = [player('1', [1, 2, 3], 1000)];
    const json = JSON.parse(backupJson([], farm, 5));
    expect(json.farm).toHaveLength(1);
    expect(backupCounts([], farm)).toEqual({ records: 3, accounts: 1 });
    expect(localSnapshot([], backupJson([], farm), farm)).toMatchObject({ records: 3, accounts: 1, updatedAt: 1000 });
  });

  it('restores farm players from a backup, skipping one that asked to be deleted', async () => {
    const store = await import('../src/state/store');
    const added = await store.applyFarmBackup([player('keep', [1, 2]), player('gone', [7])], 'gone');
    expect(added).toBe(2);
    expect(store.getState().farm.map((p) => p.id)).toEqual(['keep']);
    expect(await store.applyFullBackup({ accounts: [], farm: [player('keep', [1, 2, 3])] })).toBe(1);
    expect((await loadFarmPlayer('keep'))?.records).toHaveLength(3);
  });
});
