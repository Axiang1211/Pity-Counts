import { describe, expect, it } from 'vitest';
import { excelToAccount, parseTrackerJson } from '../src/core/excel';
import { analyseAccount } from '../src/core/pity';
import type { Account, GameId } from '../src/core/types';
import { exportLegacy, exportUigfV4, mergeRecords, parseInterchange } from '../src/core/uigf';
import { testMeta } from './helpers';

const meta = testMeta('hk4e');
const parsed = parseTrackerJson(JSON.stringify({
  'wish-uid': '800000001',
  'wish-counter-character-event': { pulls: [
    // Same-second duplicate items are legitimate separate pulls, including two golds.
    { id: 'unknown', type: 'unknown_3_star', time: '2024-01-02 12:00:00' },
    { id: 'unknown', type: 'unknown_3_star', time: '2024-01-02 12:00:00' },
    { id: 'jean', type: 'character', time: '2024-01-02 12:00:00' },
    { id: 'kamisato_ayaka', type: 'character', time: '2024-01-02 12:00:00' },
    { id: 'unknown', type: 'unknown_3_star', time: '2024-01-03 12:00:00' },
    { id: 'kamisato_ayaka', type: 'character', time: '2024-01-03 12:00:00' },
  ] },
}), { hk4e: meta })!;
const account: Account = {
  ...excelToAccount(parsed, '800000001', 8, meta),
  key: 'hk4e:800000001', createdAt: 0, updatedAt: 0,
};
const api = account.records.map((r, i) => ({
  ...r, source: undefined, id: String(1800000000000000000n + BigInt(i)),
}));

describe('tracker JSON → interchange JSON → API sync', () => {
  for (const format of ['v4', 'legacy'] as const) {
    it(`preserves provenance and pity through ${format} export and repeated sync`, () => {
      const json = format === 'v4' ? exportUigfV4([account]).json : exportLegacy(account).json;
      const text = JSON.stringify(json);
      // This is the same detection order used by the file import screen.
      expect(parseTrackerJson(text, { hk4e: meta })).toBeUndefined();
      const restored = parseInterchange(text, { hk4e: meta }).accounts[0]!;
      expect(restored.records.every(r => r.source === 'excel')).toBe(true);
      for (const [existing, incoming] of [[restored.records, api], [api, restored.records]]) {
        const result = mergeRecords(existing!, incoming!);
        expect(result.records).toEqual(api);
        expect(result.added).toBe(0);
        expect(mergeRecords(result.records, restored.records).records).toEqual(api);
        expect(analyseAccount({ ...account, records: result.records }, meta).pools[0]!.fiveStars.map(f => f.pity))
          .toEqual([3, 1, 2]);
      }
    });
  }

  it('keeps older imported history when only the recent pulls are available from the API', () => {
    const restored = parseInterchange(JSON.stringify(exportUigfV4([account]).json)).accounts[0]!;
    const result = mergeRecords(restored.records, api.slice(4));
    expect(result.records).toEqual([...restored.records.slice(0, 4), ...api.slice(4)]);
    expect(result.added).toBe(0);
    expect(mergeRecords(result.records, api.slice(4)).records).toEqual(result.records);
  });

  it('does not mark official IDs as derived or coalesce identical official pulls', () => {
    const json = exportUigfV4([{ ...account, records: api }]).json;
    const restored = parseInterchange(JSON.stringify(json)).accounts[0]!;
    expect(restored.records.every(r => r.source === undefined)).toBe(true);
    expect(mergeRecords([], restored.records).records).toHaveLength(api.length);
  });

  for (const game of ['hk4e', 'hkrpg', 'nap'] as GameId[]) {
    it(`routes ${game} UIGF to its own parser`, () => {
      const text = JSON.stringify(exportUigfV4([{ ...account, game }]).json);
      expect(parseTrackerJson(text)).toBeUndefined();
      expect(parseInterchange(text).accounts[0]!.game).toBe(game);
    });
  }

  it('routes SRGF and unversioned legacy UIGF to their own parser', () => {
    const sr = JSON.stringify(exportLegacy({ ...account, game: 'hkrpg' }).json);
    expect(parseTrackerJson(sr)).toBeUndefined();
    expect(parseInterchange(sr).accounts[0]!.game).toBe('hkrpg');
    const legacy = JSON.stringify({ info: { uid: account.uid }, list: [{
      id: '1234567890123456789', time: '2024-01-02 12:00:00',
      gacha_type: '301', rank_type: '5', item_id: '10000003',
    }] });
    expect(parseTrackerJson(legacy)).toBeUndefined();
    expect(parseInterchange(legacy).accounts[0]!.records[0]!.rank).toBe(5);
  });
});
