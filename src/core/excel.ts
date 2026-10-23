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
  Chronicled: '500',
  集錄祈願: '500',
  集录祈愿: '500',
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
  gachaId?: string;
}

export interface ExcelParsed {
  format: 'paimon' | 'pity-counts' | 'star-rail-station';
  game: GameId;
  /** Present in our own exports; paimon.moe / starrailstation files don't carry it. */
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
  const s = text(c).replace('T', ' ').replace(/\//g, '-');
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(s)) return s;
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(s)) return `${s}:00`;
  return '';
}

function parseStars(c: Cell | undefined): number {
  const s = text(c);
  if (!s) return 0;
  const starChars = (s.match(/[★⭐]/g) ?? []).length;
  if (starChars > 0) return starChars;
  return Number(s);
}

/** Map Star Rail Station sheet / summary Type labels across languages to HSR gacha_type. */
function srsPoolTypeFromText(label: string): string | undefined {
  const s = label.trim().toLowerCase().replace(/[「」『』[\]()（）]/g, '');
  if (!s) return undefined;
  if (/角色联动|角色聯動|character\s*collab|collab.*char/.test(s)) return '21';
  if (/光锥联动|光錐聯動|light\s*cone\s*collab|weapon\s*collab|collab.*light|collab.*weapon/.test(s)) return '22';
  if (/角色活动|角色活動|character\s*event|char_event/.test(s)) return '11';
  if (/光锥活动|光錐活動|light\s*cone\s*event|lc_event|weapon\s*event/.test(s)) return '12';
  if (/群星跃迁|群星躍遷|常驻|常駐|stellar\s*warp|standard/.test(s)) return '1';
  if (/始发跃迁|始發躍遷|新手|departure\s*warp|starter|beginner/.test(s)) return '2';
  return undefined;
}

/** Map Star Rail Station DEV banner ID (e.g. 1001, 2073, 3075) to HSR gacha_type. */
function srsPoolTypeFromBannerId(bannerId: string | undefined): string | undefined {
  if (!bannerId || !/^\d+$/.test(bannerId)) return undefined;
  if (bannerId === '1000') return '2';
  if (bannerId.startsWith('1')) return '1';
  if (bannerId.startsWith('2')) return '11';
  if (bannerId.startsWith('3')) return '12';
  if (bannerId.startsWith('4')) return '2';
  if (bannerId.startsWith('5')) return '21';
  if (bannerId.startsWith('6')) return '22';
  return undefined;
}

function srsLangCode(raw: string): string {
  const s = raw.trim().toLowerCase();
  if (s === 'cn' || s === 'chs' || s === 'zh-cn') return 'zh-cn';
  if (s === 'tw' || s === 'cht' || s === 'zh-tw') return 'zh-tw';
  if (s === 'jp' || s === 'ja' || s === 'ja-jp') return 'ja-jp';
  if (s === 'kr' || s === 'ko' || s === 'ko-kr') return 'ko-kr';
  return 'en-us';
}

function isStarRailStationWorkbook(sheets: Sheet[], infoMap: Map<string, Cell | undefined>): boolean {
  const url = text(infoMap.get('url')).toLowerCase();
  if (url.includes('starrailstation.com') || infoMap.has('ccompat') || infoMap.has('ever')) return true;
  return sheets.some((s) => {
    const h = (s.rows[0] ?? []).map((c) => text(c).toLowerCase());
    return h.includes('item') && h.includes('rarity') && h.some((col) => col.startsWith('dev') || col === '#no');
  });
}

function parseStarRailStationSheets(sheets: Sheet[], infoMap: Map<string, Cell | undefined>): ExcelParsed {
  // Build Banner Name -> gachaType mapping from the Summary sheet (Type, Name, Rate UP, Warps...)
  const bannerToType = new Map<string, string>();
  for (const sheet of sheets) {
    const header = (sheet.rows[0] ?? []).map((h) => text(h).toLowerCase());
    if (header[0] === 'type' && header[1] === 'name' && (header.includes('warps') || header.includes('rate up'))) {
      for (const r of sheet.rows.slice(1)) {
        const pType = srsPoolTypeFromText(text(r[0]));
        const bName = text(r[1]);
        if (pType && bName) bannerToType.set(bName, pType);
      }
    }
  }

  const rows: ExcelRow[] = [];
  let matchedSheets = 0;
  const fallbackOrder = ['1', '2', '11', '12', '21', '22'];
  let warpSheetIdx = 0;

  for (const sheet of sheets) {
    const header = (sheet.rows[0] ?? []).map((h) => text(h).toLowerCase());
    const col = (...names: string[]) => header.findIndex((h) => names.includes(h));
    const cItem = col('item');
    const cTime = col('time');
    const cRank = col('rarity', '⭐', 'rank', 'star');
    const cBanner = col('banner');
    const cDev = header.findIndex((h) => h.startsWith('dev'));
    if (cItem < 0 || cTime < 0 || cRank < 0) continue;

    matchedSheets += 1;
    const sheetPoolType = srsPoolTypeFromText(sheet.name);
    const positionalType = fallbackOrder[warpSheetIdx] ?? '11';
    warpSheetIdx += 1;

    for (const r of sheet.rows.slice(1)) {
      const name = text(r[cItem]);
      const time = cellTime(r[cTime]);
      const stars = parseStars(r[cRank]);
      if (!name || !time || !stars) continue;

      const bannerName = cBanner >= 0 ? text(r[cBanner]) : '';
      const devRaw = cDev >= 0 ? text(r[cDev]) : '';
      const devParts = devRaw ? devRaw.split(',').map((s) => s.trim()) : [];
      const devItemId = devParts[0] && /^\d+$/.test(devParts[0]) ? devParts[0] : undefined;
      const devBannerId = devParts[2] && /^\d+$/.test(devParts[2]) ? devParts[2] : undefined;
      const devRecordId = devParts[3] && /^\d{1,19}$/.test(devParts[3]) ? devParts[3] : undefined;

      const gachaType =
        (bannerName ? bannerToType.get(bannerName) : undefined) ??
        sheetPoolType ??
        srsPoolTypeFromBannerId(devBannerId) ??
        positionalType;

      const itemType = devItemId ? (Number(devItemId) < 10000 ? 'Character' : 'Weapon') : '';
      rows.push({
        type: itemType,
        name,
        time,
        rank: normaliseRank('hkrpg', stars),
        gachaType,
        id: devRecordId,
        itemId: devItemId,
        gachaId: devBannerId,
      });
    }
  }

  if (!matchedSheets) throw new ExcelError('unknown-layout');
  if (!rows.length) throw new ExcelError('empty');

  const rawLang = text(infoMap.get('language'));
  return {
    format: 'star-rail-station',
    game: 'hkrpg',
    lang: rawLang ? srsLangCode(rawLang) : 'en-us',
    rows,
  };
}

/** Parse RFC 4180 CSV text (supporting multi-table concatenations) into Sheet[]. */
export function parseCsvToSheets(csvText: string): Sheet[] {
  const lines = csvText
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (!lines.length) return [];

  const splitCsvLine = (line: string): Cell[] => {
    const out: Cell[] = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i]!;
      if (inQuotes) {
        if (ch === '"' && line[i + 1] === '"') {
          cur += '"';
          i += 1;
        } else if (ch === '"') {
          inQuotes = false;
        } else {
          cur += ch;
        }
      } else if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        out.push(cur);
        cur = '';
      } else {
        cur += ch;
      }
    }
    out.push(cur);
    return out;
  };

  const sheets: Sheet[] = [];
  let current: Sheet | undefined;
  let sheetIdx = 1;
  let sawValidHeader = false;

  for (const line of lines) {
    const cells = splitCsvLine(line);
    const first = text(cells[0]).toLowerCase();
    const second = text(cells[1]).toLowerCase();
    const isHeader =
      (first === 'type' && second === 'name') ||
      (first === '#no' && second === 'rarity') ||
      (first === 'name' && second === 'start') ||
      (first === 'key' && second === 'value') ||
      first === 'paimon.moe wish history export' ||
      first === EXCEL_TITLE.toLowerCase();

    if (isHeader) {
      sawValidHeader = true;
      let name = `Sheet${sheetIdx++}`;
      if (first === 'key' && second === 'value') name = 'Information';
      else if (first === 'paimon.moe wish history export' || first === EXCEL_TITLE.toLowerCase()) name = 'Information';
      else if (first === 'name' && second === 'start') name = 'Banner List';
      current = { name, rows: [cells] };
      sheets.push(current);
    } else if (current) {
      current.rows.push(cells);
    }
  }
  if (!sawValidHeader) return [];

  // For Paimon CSVs without sheet names, infer sheet names from Banner column if needed
  for (const s of sheets) {
    const h = (s.rows[0] ?? []).map((c) => text(c).toLowerCase());
    if (h[0] === 'type' && h[1] === 'name' && h.includes('banner')) {
      const cBanner = h.indexOf('banner');
      const firstBanner = text(s.rows[1]?.[cBanner]);
      if (firstBanner === 'Wanderlust Invocation') s.name = 'Standard';
      else if (firstBanner === 'Epitome Invocation') s.name = 'Weapon Event';
      else if (firstBanner === "Beginners' Wish") s.name = "Beginners' Wish";
      else if (firstBanner) s.name = 'Character Event';
    }
  }
  return sheets;
}

export function parseSheets(sheets: Sheet[]): ExcelParsed {
  const info = sheets.find((s) => {
    const n = s.name.toLowerCase();
    if (n === 'information') return true;
    const h0 = text(s.rows[0]?.[0]).toLowerCase();
    return h0 === 'key' && text(s.rows[0]?.[1]).toLowerCase() === 'value';
  });
  const infoMap = new Map((info?.rows ?? []).map((r) => [text(r[0]).toLowerCase(), r[1]]));

  if (isStarRailStationWorkbook(sheets, infoMap)) {
    return parseStarRailStationSheets(sheets, infoMap);
  }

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
    const cName = col('name', 'item');
    const cTime = col('time');
    const cRank = col('⭐', 'rarity', 'rank', 'star');
    const cPart = col('part');
    const cId = col('id');
    const cGacha = col('gacha type');
    const cItem = col('item id');
    if (cName < 0 || cTime < 0 || cRank < 0) continue;
    for (const r of sheet.rows.slice(1)) {
      const name = text(r[cName]);
      const time = cellTime(r[cTime]);
      const stars = parseStars(r[cRank]);
      if (!name || !time || !stars) continue;
      const id = cId >= 0 ? text(r[cId]) : '';
      const part = cPart >= 0 ? text(r[cPart]).toLowerCase() : '';
      let gachaType = cGacha >= 0 && text(r[cGacha]) ? text(r[cGacha]) : sheetType;
      if (gachaType === '301' && part === 'wish 2') gachaType = '400';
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

export function parseExcel(data: Uint8Array): ExcelParsed {
  let sheets: Sheet[];
  try {
    sheets = readXlsx(data);
  } catch {
    // Fallback: check if the user passed a CSV text file
    try {
      const csvText = new TextDecoder().decode(data);
      const csvSheets = parseCsvToSheets(csvText);
      if (csvSheets.length) return parseSheets(csvSheets);
    } catch (e) {
      if (e instanceof ExcelError) throw e;
    }
    throw new ExcelError('not-excel');
  }
  return parseSheets(sheets);
}

/**
 * Parse Paimon.moe JSON backup (`paimon-moe-local-data.json`, which includes `wish-counter-chronicled`)
 * or Star Rail Station JSON backup into {@link ExcelParsed}. Returns `undefined` if the JSON is not a
 * tracker backup (so the caller can proceed with standard UIGF / SRGF parsing).
 */
export function parseTrackerJson(
  rawText: string,
  metas: Partial<Record<GameId, MetadataIndex>> = {},
): ExcelParsed | undefined {
  let data: Record<string, unknown>;
  try {
    data = JSON.parse(rawText.replace(/^\uFEFF/, '')) as Record<string, unknown>;
  } catch {
    return undefined;
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return undefined;

  // Standard interchange files also contain arrays of numeric IDs and timestamps.
  // Let parseInterchange handle them before the permissive tracker detection below.
  const info = data.info as Record<string, unknown> | undefined;
  if (info && typeof info === 'object' && (
    (typeof info.version === 'string' && /^v4\./.test(info.version)) ||
    info.uigf_version || info.srgf_version || (info.uid && Array.isArray(data.list))
  )) return undefined;

  // 1. Paimon.moe local data JSON (`wish-counter-character-event`, `wish-counter-chronicled`, etc.)
  const paimonPoolMap: Record<string, string> = {
    'wish-counter-character-event': '301',
    'wish-counter-weapon-event': '302',
    'wish-counter-standard': '200',
    'wish-counter-beginners': '100',
    'wish-counter-chronicled': '500',
  };
  const hasPaimonKeys = Object.keys(data).some((k) =>
    Object.keys(paimonPoolMap).some((pk) => k === pk || k.endsWith(`-${pk}`)),
  );
  if (hasPaimonKeys) {
    const meta = metas.hk4e;
    const rows: ExcelRow[] = [];
    for (const [poolKey, defaultGachaType] of Object.entries(paimonPoolMap)) {
      const counter = (data[poolKey] ??
        Object.entries(data).find(([k]) => k.endsWith(`-${poolKey}`))?.[1]) as
        | { pulls?: Array<Record<string, unknown>> }
        | undefined;
      if (!counter || !Array.isArray(counter.pulls)) continue;
      for (const p of counter.pulls) {
        const rawId = String(p.id ?? '').trim();
        const time = cellTime(String(p.time ?? ''));
        if (!rawId || !time) continue;
        const itemId = meta?.itemIdByName(rawId) ?? '';
        const item = itemId ? meta?.item(itemId) : undefined;
        const pType = String(p.type ?? '');
        const rank: 3 | 4 | 5 = item?.r ?? (pType === 'unknown_3_star' ? 3 : normaliseRank('hk4e', Number(p.rate ?? 3)));
        const code = String(p.code ?? '');
        const gachaType = code === '400' ? '400' : defaultGachaType;
        rows.push({
          type: pType === 'character' ? 'Character' : 'Weapon',
          name: item?.n.en ?? rawId.replace(/_/g, ' '),
          time,
          rank,
          gachaType,
          itemId: itemId || undefined,
        });
      }
    }
    if (!rows.length) throw new ExcelError('empty');
    const rawUid = String(data['wish-uid'] ?? '').trim();
    const serverStr = String(data.server ?? '').toLowerCase();
    const tz = serverStr === 'america' ? -5 : serverStr === 'europe' ? 1 : 8;
    return {
      format: 'paimon',
      game: 'hk4e',
      uid: /^\d{6,10}$/.test(rawUid) ? rawUid : undefined,
      timezone: tz,
      lang: 'en-us',
      rows,
    };
  }

  // 2. Star Rail Station JSON backup (contains warp arrays with { id, banner, uid, time })
  const srsRows: ExcelRow[] = [];
  const metaHsr = metas.hkrpg;
  const visitSrsArray = (arr: unknown[], fallbackGachaType?: string) => {
    for (const entry of arr) {
      if (!entry || typeof entry !== 'object') continue;
      const e = entry as Record<string, unknown>;
      const rawItemId = e.id !== undefined ? String(e.id).trim() : '';
      const rawRecordId = e.uid !== undefined ? String(e.uid).trim() : '';
      const rawBanner = e.banner !== undefined ? String(e.banner).trim() : '';
      const rawTime = e.time;
      if (!rawItemId || !/^\d+$/.test(rawItemId) || rawTime === undefined) continue;
      let timeStr = '';
      if (typeof rawTime === 'number') {
        const ms = rawTime > 1e11 ? rawTime : rawTime * 1000;
        timeStr = new Date(ms + 8 * 3600 * 1000).toISOString().slice(0, 19).replace('T', ' ');
      } else {
        timeStr = cellTime(String(rawTime));
      }
      if (!timeStr) continue;
      const item = metaHsr?.item(rawItemId);
      const stars = item?.r ?? normaliseRank('hkrpg', Number(e.rarity ?? 3));
      const gachaType = srsPoolTypeFromBannerId(rawBanner) ?? fallbackGachaType ?? '11';
      srsRows.push({
        type: Number(rawItemId) < 10000 ? 'Character' : 'Weapon',
        name: item?.n.en ?? `#${rawItemId}`,
        time: timeStr,
        rank: stars,
        gachaType,
        id: /^\d{1,19}$/.test(rawRecordId) ? rawRecordId : undefined,
        itemId: rawItemId,
        gachaId: /^\d+$/.test(rawBanner) ? rawBanner : undefined,
      });
    }
  };

  for (const [k, v] of Object.entries(data)) {
    if (Array.isArray(v)) {
      visitSrsArray(v, srsPoolTypeFromText(k));
    } else if (v && typeof v === 'object') {
      for (const [subK, subV] of Object.entries(v as Record<string, unknown>)) {
        if (Array.isArray(subV)) visitSrsArray(subV, srsPoolTypeFromText(subK));
      }
    }
  }
  if (srsRows.length > 0) {
    return {
      format: 'star-rail-station',
      game: 'hkrpg',
      lang: 'en-us',
      rows: srsRows,
    };
  }

  return undefined;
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
    const itemType = row.type || (item ? (item.t === 'character' ? 'Character' : 'Weapon') : '');
    const record: GachaRecord = {
      id,
      uid,
      gachaType: row.gachaType,
      itemId,
      name: row.name,
      itemType,
      rank: item?.r ?? row.rank,
      time: row.time,
    };
    if (row.gachaId) record.gachaId = row.gachaId;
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
