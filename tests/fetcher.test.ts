import { describe, expect, it } from 'vitest';
import { parseGachaUrl } from '../src/core/authkey';
import { fetchGachaLog, GachaApiError, type ApiGachaItem, type ProxyRequest } from '../src/core/fetcher';
import { testMeta } from './helpers';

const URL_HK4E =
  'https://public-operation-hk4e.mihoyo.com/gacha_info/api/getGachaLog?authkey_ver=1&sign_type=2&authkey=k&game_biz=hk4e_cn&region=cn_gf01&lang=zh-cn';
const URL_NAP =
  'https://public-operation-nap.mihoyo.com/common/gacha_record/api/getGachaLog?authkey_ver=1&sign_type=2&authkey=k&game_biz=nap_cn&region=prod_gf_cn&lang=zh-cn';

function item(id: number, gachaType: string, extra: Partial<ApiGachaItem> = {}): ApiGachaItem {
  return { uid: '100000001', gacha_type: gachaType, item_id: '', name: '神里绫华', time: '2024-01-01 00:00:00', rank_type: '3', id: String(1700000000000000000n + BigInt(id)), ...extra };
}

describe('fetchGachaLog', () => {
  it('pages with end_id, stops at known ids and keeps 400 records in the 301 pool', async () => {
    const seen: ProxyRequest[] = [];
    // 301 pool has ids 45..1 newest first (some are gacha_type 400); other pools are empty.
    const all = Array.from({ length: 45 }, (_, i) => item(45 - i, i % 3 === 0 ? '400' : '301'));
    const result = await fetchGachaLog({
      parsed: parseGachaUrl(URL_HK4E),
      meta: testMeta('hk4e'),
      lang: 'zh-cn',
      delayMs: 0,
      latestKnownId: () => item(5, '301').id, // already have ids 1..5
      request: async (body) => {
        seen.push(body);
        if (body.params.gacha_type !== '301') return { retcode: 0, message: 'OK', data: { list: [] } };
        const end = body.params.end_id!;
        const start = end === '0' ? 0 : all.findIndex((x) => x.id === end) + 1;
        return { retcode: 0, message: 'OK', data: { list: all.slice(start, start + 20), region: 'cn_gf01' } };
      },
    });
    expect(result.uid).toBe('100000001');
    expect(result.records).toHaveLength(40);
    expect(result.records.some((r) => r.gachaType === '400')).toBe(true);
    expect(result.records[0]!.itemId).toBe('10000002'); // name → id via metadata
    const pages301 = seen.filter((b) => b.params.gacha_type === '301');
    expect(pages301.map((b) => b.params.end_id)).toEqual(['0', all[19]!.id, all[39]!.id]);
    expect(pages301[0]!.params.init_type).toBe('301');
    expect(pages301[0]!.params.authkey).toBe('k');
  });

  it('uses real_gacha_type for ZZZ and the requested channel as gacha type', async () => {
    const result = await fetchGachaLog({
      parsed: parseGachaUrl(URL_NAP),
      meta: testMeta('nap'),
      lang: 'zh-cn',
      delayMs: 0,
      request: async (body) => {
        const type = body.params.real_gacha_type;
        expect(body.params.gacha_type).toBeUndefined();
        if (type !== '2') return { retcode: 0, message: 'OK', data: { list: [] } };
        return { retcode: 0, message: 'OK', data: { list: [item(1, '2001', { rank_type: '4', item_id: '1021' })] } };
      },
    });
    expect(result.records[0]!.gachaType).toBe('2');
    expect(result.records[0]!.rank).toBe(5);
  });

  it('maps authkey errors', async () => {
    await expect(
      fetchGachaLog({
        parsed: parseGachaUrl(URL_HK4E),
        meta: testMeta('hk4e'),
        lang: 'zh-cn',
        delayMs: 0,
        request: async () => ({ retcode: -101, message: 'authkey timeout', data: null }),
      }),
    ).rejects.toMatchObject({ code: 'authkey-expired' } satisfies Partial<GachaApiError>);
  });

  it('retries when visiting too frequently', async () => {
    let calls = 0;
    const result = await fetchGachaLog({
      parsed: parseGachaUrl(URL_HK4E),
      meta: testMeta('hk4e'),
      lang: 'zh-cn',
      delayMs: 0,
      request: async () => {
        calls += 1;
        return calls === 1 ? { retcode: -110, message: 'visit too frequently', data: null } : { retcode: 0, message: 'OK', data: { list: [] } };
      },
    });
    expect(result.records).toHaveLength(0);
    expect(calls).toBeGreaterThan(1);
  });
});
