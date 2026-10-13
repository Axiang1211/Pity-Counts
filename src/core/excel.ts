import { translate } from '../i18n/translate';
import { DEFAULT_GAMES, normaliseRank } from './games';
import type { MetadataIndex } from './metadata';
import { recordEpoch } from './metadata';
import { sortRecords } from './pity';
import type { Account, GachaRecord, GameId } from './types';
import { APP_NAME, type ImportedAccount } from './uigf';
import { excelSerialToText, readXlsx, writeXlsx, type Cell, type Sheet } from './xlsx';

/**
 * Excel interchange, laid out like paimon.moe's "Wish History" export: one sheet per banner
 * with Type / Name / Time / ⭐ / Pity / #Roll / Group / Banner / Part, plus an Information sheet.
 * Our exports add ID, Gacha Type and Item ID columns (ignored by other tools) so re-imports are
 * lossless; paimon.moe files have no UID or pull ids, so the importer asks for the UID/server
 * and derives stable ids from the time (see {@link syntheticId}).
 */
export const EXCEL_TITLE = 'Pity Counts Gacha History Export';
const COLUMNS = ['Type', 'Name', 'Time', '⭐', 'Pity', '#Roll', 'Group', 'Banner', 'Part', 'ID', 'Gacha Type', 'Item ID'];

/** paimon.moe sheet names (Genshin) → gacha_type. Character Event holds both 301 and 400. */
const PAIMON_SHEETS: Record<string, string> = {
  'Character Event': '301',
  'Weapon Event': '302',
  Standard: '200',
  "Beginners' Wish": '100',
  'Chronicled Wish': '500',
};

/** English pool name, trimmed to Excel's sheet-name rules. */
function sheetName(nameKey: string): string {
  return translate('en', nameKey).replace(/[:\\/?*[\]]/g, '').slice(0, 31);
}

function sheetTypes(game: GameId): Map<string, string> {
  const map = new Map<string, string>();
  if (game === 'hk4e') for (const [name, type] of Object.entries(PAIMON_SHEETS)) map.set(name.toLowerCase(), type);
  for (const pool of DEFAULT_GAMES[game].pools) map.set(sheetName(pool.nameKey).toLowerCase(), pool.id);
  return map;
}

export interface ExcelRow {
  type: string;
  name: string;
  time: string;
  rank: 3 | 4 | 5;
  gachaType: string;
  id?: string;
  itemId?: string;
}

export interface ExcelParsed {
  format: 'paimon' | 'pity-counts';
  game: GameId;
  /** Present in our own exports; paimon.moe files don't carry it. */
  uid?: string;
  timezone?: number;
  lang?: string;
  rows: ExcelRow[];
}

export class ExcelError extends Error {
  constructor(readonly code: 'not-excel' | 'unknown-layout' | 'empty') {
    super(code);
    this.name = 'ExcelError';
  }
}

const text = (c: Cell | undefined): string => (c === null || c === undefined ? '' : String(c).trim());

function cellTime(c: Cell | undefined): string {
  if (typeof c === 'number') return excelSerialToText(c);
  const s = text(c).replace('T', ' ');
  return /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(s) ? s : '';
}

export function parseExcel(data: Uint8Array): ExcelParsed {
  let sheets: Sheet[];
  try {
    sheets = readXlsx(data);
  } catch {
    throw new ExcelError('not-excel');
  }
  const info = sheets.find((s) => s.name.toLowerCase() === 'information');
  const infoMap = new Map((info?.rows ?? []).map((r) => [text(r[0]).toLowerCase(), r[1]]));
  const title = text(info?.rows[0]?.[0]);
  const ours = title === EXCEL_TITLE;
  const game = (ours ? text(infoMap.get('game')) : 'hk4e') as GameId;
  if (!(game in DEFAULT_GAMES)) throw new ExcelError('unknown-layout');
  const types = sheetTypes(game);

  const rows: ExcelRow[] = [];
  let matchedSheets = 0;
  for (const sheet of sheets) {
    const sheetType = types.get(sheet.name.toLowerCase());
    if (!sheetType) continue;
    matchedSheets += 1;
    const header = (sheet.rows[0] ?? []).map((h) => text(h).toLowerCase());
    const col = (...names: string[]) => header.findIndex((h) => names.includes(h));
    const cType = col('type');
    const cName = col('name');
    const cTime = col('time');
    const cRank = col('⭐', 'rarity', 'rank', 'star');
    const cId = col('id');
    const cGacha = col('gacha type');
    const cItem = col('item id');
    if (cName < 0 || cTime < 0 || cRank < 0) continue;
    for (const r of sheet.rows.slice(1)) {
      const name = text(r[cName]);
      const time = cellTime(r[cTime]);
      const stars = Number(text(r[cRank]));
      if (!name || !time || !stars) continue;
      const id = cId >= 0 ? text(r[cId]) : '';
      const gachaType = cGacha >= 0 && text(r[cGacha]) ? text(r[cGacha]) : sheetType;
      rows.push({
        type: cType >= 0 ? text(r[cType]) : '',
        name,
        time,
        // Our sheets already use the 3/4/5 scale for every game.
        rank: normaliseRank('hk4e', stars),
        gachaType,
        id: /^\d{1,19}$/.test(id) ? id : undefined,
        itemId: cItem >= 0 && text(r[cItem]) ? text(r[cItem]) : undefined,
      });
    }
  }
  if (!matchedSheets) throw new ExcelError('unknown-layout');
  if (!rows.length) throw new ExcelError('empty');

  const tz = infoMap.get('timezone');
  return {
    format: ours ? 'pity-counts' : 'paimon',
    game,
    uid: ours && /^\d+$/.test(text(infoMap.get('uid'))) ? text(infoMap.get('uid')) : undefined,
    timezone: ours && tz !== undefined && tz !== null && text(tz) !== '' ? Number(tz) : undefined,
    lang: ours ? text(infoMap.get('language')) || undefined : 'en-us',
    rows,
  };
}

/**
 * Stable 19-digit id for a row without one: seconds since epoch, a marker, the pool and the
 * row's position within that second. Deterministic, so importing the same file twice is a no-op.
 */
export function syntheticId(epochMs: number, gachaType: string, seq: number): string {
  const secs = String(Math.floor(epochMs / 1000)).padStart(10, '0');
  const pool = String(Number(gachaType) % 10);
  return `${secs}9${pool}${String(seq).padStart(7, '0')}`;
}

export function excelToAccount(parsed: ExcelParsed, uid: string, timezone: number, meta?: MetadataIndex): ImportedAccount {
  const seen = new Map<string, number>();
  const records: GachaRecord[] = parsed.rows.map((row) => {
    const itemId = row.itemId ?? meta?.itemIdByName(row.name) ?? '';
    const item = itemId ? meta?.item(itemId) : undefined;
    let id = row.id;
    if (!id) {
      const key = `${row.gachaType}|${row.time}`;
      const seq = seen.get(key) ?? 0;
      seen.set(key, seq + 1);
      id = syntheticId(recordEpoch(row.time, timezone), row.gachaType, seq);
    }
    const record: GachaRecord = {
      id,
      uid,
      gachaType: row.gachaType,
      itemId,
      name: row.name,
      itemType: row.type,
      rank: item?.r ?? row.rank,
      time: row.time,
    };
    if (!row.id) record.source = 'excel';
    return record;
  });
  return { game: parsed.game, uid, timezone, lang: parsed.lang ?? '', records: sortRecords(records) };
}

/** Export one account. Genshin sheets use paimon.moe's names so the layout is familiar. */
export function exportExcel(account: Account, meta?: MetadataIndex, now = Date.now()): Uint8Array {
  const game = account.game;
  const pools = DEFAULT_GAMES[game].pools;
  const paimonName = (poolId: string) => Object.entries(PAIMON_SHEETS).find(([, t]) => t === poolId)?.[0];
  const sorted = sortRecords([...account.records]);
  const sheets: Sheet[] = [];
  for (const pool of pools) {
    const own = sorted.filter((r) => pool.gachaTypes.includes(r.gachaType));
    if (!own.length && pool.hideWhenEmpty) continue;
    const rows: Cell[][] = [COLUMNS];
    let pity4 = 0;
    let pity5 = 0;
    let group = 0;
    let lastTime = '';
    own.forEach((r, i) => {
      pity4 += 1;
      pity5 += 1;
      if (r.time !== lastTime) {
        group += 1;
        lastTime = r.time;
      }
      const pity = r.rank === 5 ? pity5 : r.rank === 4 ? pity4 : 1;
      if (r.rank === 5) pity5 = 0;
      if (r.rank >= 4) pity4 = 0;
      const enName = (r.itemId && meta?.item(r.itemId)?.n.en) || r.name;
      rows.push([
        r.itemType,
        enName,
        r.time,
        r.rank,
        pity,
        i + 1,
        group,
        '',
        r.gachaType === '400' ? 'Wish 2' : '',
        r.source === 'excel' ? '' : r.id,
        r.gachaType,
        r.itemId || '',
      ]);
    });
    sheets.push({
      name: (game === 'hk4e' && paimonName(pool.id)) || sheetName(pool.nameKey),
      rows,
      widths: [11, 34, 20, 5, 6, 8, 8, 18, 8, 22, 11, 11],
    });
  }
  sheets.push({
    name: 'Information',
    rows: [
      [EXCEL_TITLE, null],
      ['Version', 1],
      ['Export Date', new Date(now).toISOString().slice(0, 19).replace('T', ' ')],
      ['Exported By', APP_NAME],
      ['Game', game],
      ['UID', account.uid],
      ['Timezone', account.timezone],
      ['Language', account.lang],
    ],
    widths: [16, 34],
  });
  return writeXlsx(sheets);
}
