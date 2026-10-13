import { strToU8, zipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { excelToAccount, exportExcel, parseExcel, syntheticId } from '../src/core/excel';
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
        ['Character', 'Kamisato Ayaka', '2024-01-06 12:00:00', 5, 1, 4, 2, 'X', ''],
      ],
    },
    { name: 'Weapon Event', rows: [HEADER] },
    { name: 'Standard', rows: [HEADER, ['Character', 'Jean', '2024-01-07 08:00:00', 5, 1, 1, 1, 'Wanderlust Invocation', '']] },
    { name: 'Banner List', rows: [['Name', 'Start', 'End']] },
    { name: 'Information', rows: [['Paimon.moe Wish History Export', null], ['Version', 3]] },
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

describe('paimon.moe Excel import', () => {
  const meta = testMeta('hk4e');

  it('parses the layout, asks for a UID and derives stable ids', () => {
    const parsed = parseExcel(paimonWorkbook());
    expect(parsed).toMatchObject({ format: 'paimon', game: 'hk4e', uid: undefined });
    expect(parsed.rows).toHaveLength(5);
    const acc = excelToAccount(parsed, '812345678', 8, meta);
    expect(acc.records.every((r) => r.source === 'excel' && /^\d{19}$/.test(r.id))).toBe(true);
    expect(new Set(acc.records.map((r) => r.id)).size).toBe(5);
    expect(acc.records.find((r) => r.name === 'Kamisato Ayaka')!.itemId).toBe('10000002');
    // Same file again → same ids → nothing new.
    expect(mergeRecords(acc.records, excelToAccount(parseExcel(paimonWorkbook()), '812345678', 8, meta).records).added).toBe(0);
    // Pity from the sheet is reproduced: Jean at 2, Ayaka at 2 (counted from Jean).
    const rule = DEFAULT_GAMES.hk4e.pools.find((p) => p.id === '301')!;
    expect(analysePool(rule, acc.records, meta, 8).fiveStars.map((f) => f.pity)).toEqual([2, 2]);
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
