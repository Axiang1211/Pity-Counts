import { describe, expect, it } from 'vitest';
import type { Account } from '../src/core/types';
import { exportLegacy, exportUigfV4, mergeRecords, parseInterchange, UigfError } from '../src/core/uigf';
import { rec, testMeta } from './helpers';

const v4 = {
  info: { export_timestamp: 1700000000, export_app: 'Other', export_app_version: '1.0', version: 'v4.0' },
  hk4e: [
    {
      uid: '800000001',
      timezone: 8,
      lang: 'zh-cn',
      list: [
        { uigf_gacha_type: '301', gacha_type: '400', item_id: '10000052', count: '1', time: '2024-01-02 00:00:00', name: '雷电将军', item_type: '角色', rank_type: '5', id: '1700000000000000002' },
        { uigf_gacha_type: '301', gacha_type: '301', item_id: '', time: '2024-01-01 00:00:00', name: '神里绫华', id: '1700000000000000001' },
      ],
    },
  ],
  hkrpg: [{ uid: '100000001', timezone: 8, list: [{ gacha_id: '2003', gacha_type: '11', item_id: '1003', time: '2024-01-01 00:00:00', rank_type: '5', id: '1700000000000000003' }] }],
  nap: [{ uid: '10000002', timezone: 8, list: [{ gacha_type: '2', item_id: '1021', time: '2024-07-04 12:00:00', rank_type: '4', id: '1700000000000000004' }] }],
};

describe('UIGF import', () => {
  it('reads UIGF v4 for all three games and fills gaps from metadata', () => {
    const r = parseInterchange(JSON.stringify(v4), { hk4e: testMeta('hk4e') });
    expect(r.format).toBe('uigf-v4');
    expect(r.accounts.map((a) => a.game)).toEqual(['hk4e', 'hkrpg', 'nap']);
    const g = r.accounts[0]!;
    expect(g.records[0]!.gachaType).toBe('400');
    const ayaka = g.records.find((x) => x.id === '1700000000000000001')!;
    expect(ayaka.itemId).toBe('10000002'); // resolved by name
    expect(ayaka.rank).toBe(5); // rank_type missing → metadata
    expect(r.accounts[2]!.records[0]!.rank).toBe(5); // ZZZ S-rank "4" → 5
  });

  it('reads legacy UIGF v3 and SRGF', () => {
    const legacy = { info: { uid: '800000001', lang: 'zh-cn', uigf_version: 'v3.0' }, list: v4.hk4e[0]!.list };
    const r1 = parseInterchange(JSON.stringify(legacy));
    expect(r1.format).toBe('uigf-legacy');
    expect(r1.accounts[0]!.timezone).toBe(8);
    const srgf = { info: { uid: '600000001', srgf_version: 'v1.0', region_time_zone: -5 }, list: v4.hkrpg[0]!.list };
    const r2 = parseInterchange(JSON.stringify(srgf));
    expect(r2.format).toBe('srgf');
    expect(r2.accounts[0]!.game).toBe('hkrpg');
    expect(r2.accounts[0]!.timezone).toBe(-5);
  });

  it('rejects junk', () => {
    expect(() => parseInterchange('nope')).toThrow(UigfError);
    expect(() => parseInterchange('{"foo":1}')).toThrow(UigfError);
    const bad = { ...v4, hk4e: [{ ...v4.hk4e[0], list: [{ gacha_type: '301', id: 'abc', time: 'x' }] }] };
    expect(() => parseInterchange(JSON.stringify(bad))).toThrow(UigfError);
  });
});

describe('UIGF export', () => {
  const account: Account = {
    key: 'hk4e:800000001',
    game: 'hk4e',
    uid: '800000001',
    timezone: 8,
    lang: 'zh-tw',
    records: [rec({ gachaType: '400', itemId: '10000052', rank: 5, name: '雷電將軍' }), rec({ gachaType: '301', itemId: '', name: 'Kamisato Ayaka' })],
    createdAt: 0,
    updatedAt: 0,
    savedUrl: { url: 'https://secret?authkey=x', savedAt: 0 },
  };

  it('round-trips through UIGF v4', () => {
    const { json, warnings } = exportUigfV4([account], { hk4e: testMeta('hk4e') }, 1700000000000);
    expect(warnings.missingItemId).toBe(0);
    const list = (json.hk4e as Array<{ list: Array<Record<string, string>> }>)[0]!.list;
    expect(list[0]!.uigf_gacha_type).toBe('301');
    expect(list[0]!.gacha_type).toBe('400');
    expect(list[1]!.item_id).toBe('10000002');
    expect(JSON.stringify(json)).not.toContain('authkey');
    const back = parseInterchange(JSON.stringify(json));
    expect(back.accounts[0]!.records).toHaveLength(2);
    expect(back.accounts[0]!.records[0]!.rank).toBe(5);
  });

  it('exports ZZZ ranks on the game scale and legacy SRGF', () => {
    const nap: Account = { ...account, key: 'nap:1', game: 'nap', records: [rec({ gachaType: '2', itemId: '1021', rank: 5 })] };
    const { json } = exportUigfV4([nap]);
    expect((json.nap as Array<{ list: Array<Record<string, string>> }>)[0]!.list[0]!.rank_type).toBe('4');
    const sr: Account = { ...account, game: 'hkrpg', records: [rec({ gachaType: '11', gachaId: '2003', itemId: '1003', rank: 5 })] };
    const legacy = exportLegacy(sr).json as { info: Record<string, unknown> };
    expect(legacy.info.srgf_version).toBe('v1.0');
    expect(() => exportLegacy(nap)).toThrow();
  });

  it('merges without duplicates', () => {
    const a = rec({ gachaType: '301' });
    const b = rec({ gachaType: '301' });
    const { records, added } = mergeRecords([a], [a, b]);
    expect(records.map((r) => r.id)).toEqual([a.id, b.id]);
    expect(added).toBe(1);
  });
});
