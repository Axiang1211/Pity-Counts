import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { excelToAccount, exportExcel, parseExcel, parseTrackerJson, syntheticId } from '../src/core/excel';
import { analysePool, sortRecords } from '../src/core/pity';
import { DEFAULT_GAMES } from '../src/core/games';
import type { Account } from '../src/core/types';
import { mergeRecords } from '../src/core/uigf';
import { readXlsx, writeXlsx } from '../src/core/xlsx';
import { rec, testMeta } from './helpers';

const HEADER = ['Type', 'Name', 'Time', '⭐', 'Pity', '#Roll', 'Group', 'Banner', 'Part'];

/** A workbook shaped like paimon.moe's "Wish History" export. */
function paimonWorkbook() {
  return writeXlsx([
    {
      name: 'Character Event',
      rows: [
        HEADER,
        ['Weapon', 'Cool Steel', '2024-01-05 10:00:00', 3, 1, 1, 1, 'X', ''],
        ['Character', 'Jean', '2024-01-05 10:00:00', 5, 2, 2, 1, 'X', ''],
        ['Weapon', 'Cool Steel', '2024-01-05 10:00:00', 3, 1, 3, 1, 'X', ''],
        ['Character', 'Kamisato Ayaka', '2024-01-06 12:00:00', 5, 1, 4, 2, 'X', 'Wish 2'],
      ],
    },
    { name: 'Weapon Event', rows: [HEADER] },
    { name: 'Standard', rows: [HEADER, ['Character', 'Jean', '2024-01-07 08:00:00', 5, 1, 1, 1, 'Wanderlust Invocation', '']] },
    { name: 'Banner List', rows: [['Name', 'Start', 'End']] },
    { name: 'Information', rows: [['Paimon.moe Wish History Export', null], ['Version', 3]] },
  ]);
}

/** A workbook shaped like Star Rail Station's Warp Export (.xlsx). */
function starRailStationWorkbook() {
  const srsHeader = ['#No', 'Rarity', 'Item', 'Pity', 'Time', 'Banner', 'DEV (id,manual,banner,uid)'];
  return writeXlsx([
    {
      name: 'Summary',
      rows: [
        ['Type', 'Name', 'Rate UP', 'Warps', '5★', 'RateUP%', 'AVG Pity 5★', '4★', 'AVG Pity 4★', 'Start Time', 'End Time'],
        ['群星跃迁', '群星跃迁', '', 2, 1, '', 47, 0, 0, '', ''],
        ['角色活动跃迁', '虹隽晨昏', '风堇', 2, 1, 0, 5, 1, 1, '2025-05-20', '2025-06-11'],
        ['光锥活动跃迁', '流光定影', '致长夜的星光', 1, 1, 1, 65, 0, 0, '2025-09-23', '2025-10-15'],
        ['「角色联动跃迁」', '圣剑辉烈之誓', 'Saber', 1, 1, 1, 76, 0, 0, '2025-07-10', '2025-08-13'],
      ],
    },
    {
      name: '群星跃迁',
      rows: [
        srsHeader,
        [1, '★★★', '匿影', '', '2025-05-09 10:41:49', '群星跃迁', '20018,false,1001,1746785400000133710'],
        [2, '★★★★★', '制胜的瞬间', 47, '2025-07-29 04:48:00', '群星跃迁', '23005,false,1001,1753762200000062710'],
      ],
    },
    {
      name: '始发跃迁',
      rows: [srsHeader],
    },
    {
      name: '角色活动跃迁',
      rows: [
        srsHeader,
        [1, '★★★★', '玲可', 1, '2025-05-23 19:31:20', '虹隽晨昏', '1110,false,2073,1748027400000081310'],
        [2, '★★★★★', '瓦尔特', 5, '2025-05-23 19:31:20', '虹隽晨昏', '1004,false,2073,1748027400000081710'],
        [3, '★★★★★', 'Saber', 76, '2025-07-12 12:00:00', '圣剑辉烈之誓', '1503,false,5001,1752312000000000110'],
      ],
    },
    {
      name: '光锥活动跃迁',
      rows: [
        srsHeader,
        [1, '★★★★★', '致长夜的星光', 65, '2025-09-24 05:08:57', '流光定影', '23049,false,3088,1758690600000919010'],
      ],
    },
    {
      name: 'Information',
      rows: [
        ['Key', 'Value'],
        ['CCompat', 1],
        ['EVer', 1],
        ['URL', 'https://starrailstation.com/cn/warp#settings|'],
        ['Language', 'cn'],
      ],
    },
  ]);
}

describe('xlsx', () => {
  it('reads shared strings, rich text, numbers and sparse cells', () => {
    const files = {
      'xl/workbook.xml': strToU8('<workbook xmlns:r="r"><sheets><sheet name="S &amp; T" sheetId="1" r:id="rId1"/></sheets></workbook>'),
      'xl/_rels/workbook.xml.rels': strToU8('<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>'),
      'xl/sharedStrings.xml': strToU8('<sst><si><t>Name</t></si><si><r><t>Ka</t></r><r><t>eya</t></r></si></sst>'),
      'xl/worksheets/sheet1.xml': strToU8(
        '<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1" t="inlineStr"><is><t>x&lt;y</t></is></c></row>' +
          '<row r="3"><c r="A3" t="s"><v>1</v></c><c r="B3"><v>4.5</v></c></row></sheetData></worksheet>',
      ),
    };
    const [sheet] = readXlsx(zipSync(files));
    expect(sheet!.name).toBe('S & T');
    expect(sheet!.rows).toEqual([['Name', null, 'x<y'], [], ['Kaeya', 4.5]]);
  });

  it('round-trips what it writes and rejects non-xlsx data', () => {
    const rows = [['a', 1, 'é & <b>'], ['line\nbreak', 2.5, null]];
    expect(readXlsx(writeXlsx([{ name: 'One', rows }]))[0]!.rows).toEqual([['a', 1, 'é & <b>'], ['line\nbreak', 2.5]]);
    expect(() => readXlsx(new Uint8Array([1, 2, 3]))).toThrow();
  });
});

describe('paimon.moe Excel & JSON import', () => {
  const meta = testMeta('hk4e');

  it('parses the layout, maps Wish 2 to 400, asks for a UID and derives stable ids', () => {
    const parsed = parseExcel(paimonWorkbook());
    expect(parsed).toMatchObject({ format: 'paimon', game: 'hk4e', uid: undefined });
    expect(parsed.rows).toHaveLength(5);
    const acc = excelToAccount(parsed, '812345678', 8, meta);
    expect(acc.records.every((r) => r.source === 'excel' && /^\d{19}$/.test(r.id))).toBe(true);
    expect(new Set(acc.records.map((r) => r.id)).size).toBe(5);
    const ayaka = acc.records.find((r) => r.name === 'Kamisato Ayaka')!;
    expect(ayaka.itemId).toBe('10000002');
    expect(ayaka.gachaType).toBe('400');
    // Same file again → same ids → nothing new.
    expect(mergeRecords(acc.records, excelToAccount(parseExcel(paimonWorkbook()), '812345678', 8, meta).records).added).toBe(0);
    // Pity from the sheet is reproduced: Jean at 2, Ayaka at 2 (counted from Jean across 301/400).
    const rule = DEFAULT_GAMES.hk4e.pools.find((p) => p.id === '301')!;
    expect(analysePool(rule, acc.records, meta, 8).fiveStars.map((f) => f.pity)).toEqual([2, 2]);
  });

  it('parses paimon-moe-local-data.json including wish-counter-chronicled (pool 500)', () => {
    const json = JSON.stringify({
      'wish-uid': '812345678',
      server: 'Asia',
      'wish-counter-chronicled': {
        total: 2,
        pulls: [
          { type: 'character', id: 'kamisato_ayaka', time: '2025-06-02 01:00:58', pity: 74, rate: 5 },
          { type: 'weapon', id: 'mistsplitter_reforged', time: '2025-06-02 01:04:14', pity: 8, rate: 5 },
        ],
      },
    });
    const parsed = parseTrackerJson(json, { hk4e: meta });
    expect(parsed).toBeDefined();
    expect(parsed!.game).toBe('hk4e');
    expect(parsed!.uid).toBe('812345678');
    expect(parsed!.rows.map((r) => [r.gachaType, r.itemId, r.rank])).toEqual([
      ['500', '10000002', 5],
      ['500', '11509', 5],
    ]);
  });

  it('is replaced by the real API pulls instead of being counted twice', () => {
    const excel = excelToAccount(parseExcel(paimonWorkbook()), '812345678', 8, meta).records;
    const t = '2024-01-05 10:00:00';
    const api = [
      rec({ id: '1704420000000000001', gachaType: '301', time: t, rank: 3 }),
      rec({ id: '1704420000000000002', gachaType: '400', time: t, rank: 5, itemId: '10000003' }),
      rec({ id: '1704420000000000003', gachaType: '301', time: t, rank: 3 }),
    ];
    const { records, added } = mergeRecords(excel, api);
    expect(records).toHaveLength(5);
    expect(added).toBe(0);
    expect(records.filter((r) => r.time === t).every((r) => !r.source)).toBe(true);
  });

  it('keeps ids sortable by time', () => {
    expect(syntheticId(Date.parse('2024-01-05T02:00:00Z'), '301', 3)).toBe('1704420000910000003');
    const later = rec({ gachaType: '301', time: '2024-02-01 00:00:00', id: '1000000000000000001' });
    const earlier = rec({ gachaType: '301', time: '2024-01-01 00:00:00', id: '1999999999999999999' });
    expect(sortRecords([later, earlier])[0]).toBe(earlier);
  });
});

describe('Star Rail Station Excel import', () => {
  it('parses Star Rail Station workbooks with star strings, DEV metadata, and collab pools', () => {
    const parsed = parseExcel(starRailStationWorkbook());
    expect(parsed.format).toBe('star-rail-station');
    expect(parsed.game).toBe('hkrpg');
    expect(parsed.lang).toBe('zh-cn');
    expect(parsed.rows).toHaveLength(6);

    const acc = excelToAccount(parsed, '800123456', 8, testMeta('hkrpg'));
    expect(acc.records.map((r) => [r.id, r.gachaType, r.itemId, r.gachaId, r.rank, r.source])).toEqual([
      ['1746785400000133710', '1', '20018', '1001', 3, undefined],
      ['1748027400000081310', '11', '1110', '2073', 4, undefined],
      ['1748027400000081710', '11', '1004', '2073', 5, undefined],
      ['1752312000000000110', '21', '1503', '5001', 5, undefined],
      ['1753762200000062710', '1', '23005', '1001', 5, undefined],
      ['1758690600000919010', '12', '23049', '3088', 5, undefined],
    ]);
  });
});

describe('Excel export', () => {
  it('writes a paimon-style workbook that re-imports losslessly', () => {
    const account: Account = {
      key: 'hk4e:812345678',
      game: 'hk4e',
      uid: '812345678',
      timezone: 8,
      lang: 'zh-tw',
      records: [
        rec({ id: '1704420000000000001', gachaType: '301', rank: 3, name: '冷刃', itemId: '11301', itemType: '武器' }),
        rec({ id: '1704420000000000002', gachaType: '400', rank: 5, name: '雷電將軍', itemId: '10000052', itemType: '角色' }),
      ],
      createdAt: 0,
      updatedAt: 0,
    };
    const bytes = exportExcel(account, testMeta('hk4e'));
    const sheets = readXlsx(bytes);
    expect(sheets.map((s) => s.name)).toEqual(['Character Event', 'Weapon Event', 'Standard', 'Information']);
    expect(sheets[0]!.rows[2]!.slice(0, 5)).toEqual(['角色', 'Raiden Shogun', '2024-01-01 12:00:00', 5, 2]);
    const back = parseExcel(bytes);
    expect(back).toMatchObject({ format: 'pity-counts', uid: '812345678', timezone: 8 });
    const acc = excelToAccount(back, back.uid!, back.timezone!, testMeta('hk4e'));
    expect(acc.records.map((r) => [r.id, r.gachaType, r.source])).toEqual([
      ['1704420000000000001', '301', undefined],
      ['1704420000000000002', '400', undefined],
    ]);
  });

  it('reports unusable files', () => {
    expect(() => parseExcel(new Uint8Array([0]))).toThrow(/not-excel/);
    expect(() => parseExcel(writeXlsx([{ name: 'Sheet1', rows: [['a']] }]))).toThrow(/unknown-layout/);
  });
});

