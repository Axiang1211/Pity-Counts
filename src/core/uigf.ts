import { DEFAULT_GAMES, exportRank, guessTimezone, normaliseGachaType, normaliseRank } from './games';
import type { MetadataIndex } from './metadata';
import { sortRecords } from './pity';
import type { Account, GachaRecord, GameId } from './types';

/**
 * UIGF / SRGF interchange.
 *  - UIGF v4.x: one file, many accounts across hk4e / hkrpg / nap.   https://uigf.org/standards/uigf.html
 *  - UIGF v2.2 – v3.0: Genshin only, single account (`info.uid` + `list`).
 *  - SRGF v1.0: Star Rail only, single account (`info.uid` + `list`). Superseded by UIGF v4.
 */

export const APP_NAME = 'Pity Counts';
export const APP_VERSION = '0.1.0';

export interface ImportedAccount {
  game: GameId;
  uid: string;
  timezone: number;
  lang: string;
  records: GachaRecord[];
}

export type ImportFormat = 'uigf-v4' | 'uigf-legacy' | 'srgf';

export interface ImportResult {
  format: ImportFormat;
  version: string;
  accounts: ImportedAccount[];
}

export class UigfError extends Error {
  constructor(readonly code: 'not-json' | 'unknown-format' | 'invalid' , detail?: string) {
    super(detail ? `${code}: ${detail}` : code);
    this.name = 'UigfError';
  }
}

type Json = Record<string, unknown>;

const str = (v: unknown): string => (v === undefined || v === null ? '' : String(v));

function toRecord(game: GameId, uid: string, raw: Json, lang: string): GachaRecord {
  const id = str(raw.id);
  if (!/^\d{1,19}$/.test(id)) throw new UigfError('invalid', `bad id "${id}"`);
  const time = str(raw.time);
  if (!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(time)) throw new UigfError('invalid', `bad time "${time}"`);
  const record: GachaRecord = {
    id,
    uid,
    gachaType: normaliseGachaType(game, str(raw.gacha_type)),
    itemId: str(raw.item_id),
    name: str(raw.name),
    itemType: str(raw.item_type),
    rank: raw.rank_type === undefined || raw.rank_type === '' ? 3 : normaliseRank(game, str(raw.rank_type)),
    time,
  };
  if (raw.gacha_id) record.gachaId = str(raw.gacha_id);
  if (raw.count && str(raw.count) !== '1') record.count = str(raw.count);
  // Keep derived IDs distinct from official pull IDs across a JSON round-trip.
  // Otherwise a later API sync counts both copies of the same pull.
  if (raw.pity_counts_source === 'excel') record.source = 'excel';
  const recLang = str(raw.lang) || lang;
  if (recLang) record.lang = recLang;
  return record;
}

function readAccount(game: GameId, raw: Json, fallbackTz?: unknown): ImportedAccount {
  const uid = str(raw.uid);
  if (!/^\d+$/.test(uid)) throw new UigfError('invalid', `bad uid "${uid}"`);
  const list = raw.list;
  if (!Array.isArray(list)) throw new UigfError('invalid', 'missing list');
  const tzRaw = raw.timezone ?? raw.region_time_zone ?? fallbackTz;
  const timezone = tzRaw === undefined || tzRaw === '' ? guessTimezone(game, uid) : Number(tzRaw);
  const lang = str(raw.lang);
  return { game, uid, timezone, lang, records: list.map((r) => toRecord(game, uid, r as Json, lang)) };
}

/** Rarity is optional in UIGF v4; fill gaps from metadata so pity counting works. */
function fillFromMetadata(acc: ImportedAccount, meta?: MetadataIndex): void {
  if (!meta?.hasData) return;
  for (const r of acc.records) {
    if (!r.itemId && r.name) r.itemId = meta.itemIdByName(r.name) ?? '';
    const item = r.itemId ? meta.item(r.itemId) : undefined;
    if (!item) continue;
    r.rank = item.r;
    if (!r.name) r.name = item.n.en ?? r.itemId;
  }
}

export function parseInterchange(text: string, metas: Partial<Record<GameId, MetadataIndex>> = {}): ImportResult {
  let data: Json;
  try {
    data = JSON.parse(text.replace(/^﻿/, '')) as Json;
  } catch {
    throw new UigfError('not-json');
  }
  if (!data || typeof data !== 'object') throw new UigfError('unknown-format');
  const info = (data.info ?? {}) as Json;

  let result: ImportResult;
  if (typeof info.version === 'string' && /^v4\./.test(info.version)) {
    const accounts: ImportedAccount[] = [];
    for (const game of ['hk4e', 'hkrpg', 'nap'] as const) {
      const section = data[game];
      if (!Array.isArray(section)) continue;
      for (const acc of section) accounts.push(readAccount(game, acc as Json));
    }
    result = { format: 'uigf-v4', version: info.version, accounts };
  } else if (info.srgf_version) {
    const acc = readAccount('hkrpg', { ...info, list: data.list }, info.region_time_zone);
    result = { format: 'srgf', version: str(info.srgf_version), accounts: [acc] };
  } else if (info.uigf_version || (info.uid && Array.isArray(data.list))) {
    const acc = readAccount('hk4e', { ...info, list: data.list }, info.region_time_zone);
    result = { format: 'uigf-legacy', version: str(info.uigf_version) || 'v2.x', accounts: [acc] };
  } else {
    throw new UigfError('unknown-format');
  }
  for (const acc of result.accounts) fillFromMetadata(acc, metas[acc.game]);
  return result;
}

/** Merge imported / fetched records into an existing record list, de-duplicating by id. */
/**
 * Merge imported / fetched records into an existing list: de-duplicate by id, and drop
 * spreadsheet rows (`source: 'excel'`, derived ids) once the same pull exists with a real id.
 * Two pulls are "the same" when pool, time, rarity and position within that ten-pull match.
 */
export function mergeRecords(existing: GachaRecord[], incoming: GachaRecord[]): { records: GachaRecord[]; added: number } {
  const byId = new Map(existing.map((r) => [r.id, r]));
  for (const r of incoming) byId.set(r.id, { ...byId.get(r.id), ...r });
  let merged = sortRecords([...byId.values()]);
  if (merged.some((r) => r.source === 'excel')) {
    const pool = (t: string) => (t === '400' ? '301' : t);
    const keysOf = (list: GachaRecord[]) => {
      const n = new Map<string, number>();
      return list.map((r) => {
        const base = `${pool(r.gachaType)}|${r.time}|${r.rank}`;
        const k = n.get(base) ?? 0;
        n.set(base, k + 1);
        return `${base}|${k}`;
      });
    };
    const real = merged.filter((r) => r.source !== 'excel');
    const synthetic = merged.filter((r) => r.source === 'excel');
    const realKeys = new Set(keysOf(real));
    const synthKeys = keysOf(synthetic);
    const keep = new Set(synthetic.filter((_, i) => !realKeys.has(synthKeys[i]!)));
    merged = merged.filter((r) => r.source !== 'excel' || keep.has(r));
  }
  return { records: merged, added: Math.max(0, merged.length - existing.length) };
}

// --- Export ----------------------------------------------------------------------------------

export interface ExportWarnings {
  /** Records still lacking item_id (required by UIGF v4) after metadata lookup. */
  missingItemId: number;
}

function uigfGachaType(gachaType: string): string {
  return gachaType === '400' ? '301' : gachaType;
}

function exportItem(game: GameId, r: GachaRecord, meta: MetadataIndex | undefined, warn: ExportWarnings): Json {
  let itemId = r.itemId;
  if (!itemId && meta) itemId = meta.itemIdByName(r.name) ?? '';
  if (!itemId) warn.missingItemId += 1;
  const item: Json = {
    gacha_type: r.gachaType,
    item_id: itemId,
    count: r.count ?? '1',
    time: r.time,
    name: r.name,
    item_type: r.itemType,
    rank_type: exportRank(game, r.rank),
    id: r.id,
  };
  if (game === 'hk4e') item.uigf_gacha_type = uigfGachaType(r.gachaType);
  if (game === 'hkrpg') item.gacha_id = r.gachaId ?? '';
  if (r.source === 'excel') item.pity_counts_source = 'excel';
  return item;
}

function sorted(acc: Account): GachaRecord[] {
  return sortRecords([...acc.records]);
}

export function exportUigfV4(
  accounts: Account[],
  metas: Partial<Record<GameId, MetadataIndex>> = {},
  now = Date.now(),
): { json: Json; warnings: ExportWarnings } {
  const warnings: ExportWarnings = { missingItemId: 0 };
  const json: Json = {
    info: {
      export_timestamp: Math.floor(now / 1000),
      export_app: APP_NAME,
      export_app_version: APP_VERSION,
      version: 'v4.0',
    },
  };
  for (const game of Object.keys(DEFAULT_GAMES) as GameId[]) {
    const list = accounts.filter((a) => a.game === game);
    if (!list.length) continue;
    json[game] = list.map((acc) => ({
      uid: acc.uid,
      timezone: acc.timezone,
      lang: acc.lang || undefined,
      list: sorted(acc).map((r) => exportItem(game, r, metas[game], warnings)),
    }));
  }
  return { json, warnings };
}

/** Legacy single-account formats for tools that haven't moved to UIGF v4 yet. */
export function exportLegacy(account: Account, meta?: MetadataIndex, now = Date.now()): { json: Json; warnings: ExportWarnings } {
  const warnings: ExportWarnings = { missingItemId: 0 };
  const list = sorted(account).map((r) => exportItem(account.game, r, meta, warnings));
  const base = {
    uid: account.uid,
    lang: account.lang,
    region_time_zone: account.timezone,
    export_timestamp: Math.floor(now / 1000),
    export_app: APP_NAME,
    export_app_version: APP_VERSION,
  };
  if (account.game === 'hk4e') {
    return { json: { info: { ...base, export_time: formatLocal(now, account.timezone), uigf_version: 'v3.0' }, list }, warnings };
  }
  if (account.game === 'hkrpg') {
    return { json: { info: { ...base, srgf_version: 'v1.0' }, list }, warnings };
  }
  throw new UigfError('unknown-format', 'Zenless Zone Zero only has UIGF v4');
}

function formatLocal(ms: number, tz: number): string {
  const d = new Date(ms + tz * 3600 * 1000);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:${p(d.getUTCSeconds())}`;
}
