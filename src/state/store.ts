import { useEffect, useState } from 'preact/hooks';
import { config } from '../config';
import type { ParsedGachaUrl } from '../core/authkey';
import { downloadBackup, isConnected, NotConnectedError, uploadBackup } from '../core/drive';
import type { FetchResult } from '../core/fetcher';
import { guessTimezone } from '../core/games';
import { loadMetadata, type MetadataIndex } from '../core/metadata';
import { compareId } from '../core/pity';
import { fetchGlobalStats, type GlobalStats } from '../core/stats';
import { deleteFarmPlayer, listFarmPlayers, mergeFarmPlayer, saveFarmPlayer, type FarmPlayer } from '../core/farmStorage';
import * as storage from '../core/storage';
import { accountKey, GAME_IDS, type Account, type GachaRecord, type GameId } from '../core/types';
import { mergeRecords, type ImportedAccount } from '../core/uigf';
import { formatDate, t } from '../i18n';

export interface Toast {
  id: number;
  kind: 'info' | 'success' | 'error';
  text: string;
}

export interface AppState {
  ready: boolean;
  game: GameId;
  accounts: Account[];
  /** Selected account key per game. */
  selected: Partial<Record<GameId, string>>;
  metas: Partial<Record<GameId, MetadataIndex>>;
  globalStats: Partial<Record<GameId, GlobalStats | null>>;
  statsOptIn: boolean;
  /** Dreamsworld 農場 players saved on this device (backed up to Drive with the accounts). */
  farm: FarmPlayer[];
  /** Whether the backend has anonymous statistics enabled (D1 bound). Unknown until first check. */
  statsAvailable?: boolean;
  toasts: Toast[];
  /** An import waiting for the user to review its new records and confirm. */
  pendingImport?: PendingImport;
}

/** One account's part of an import preview. */
export interface ImportPreviewAccount {
  game: GameId;
  uid: string;
  /** No account with this UID existed before. */
  isNew: boolean;
  /** Records this import adds (not already stored), oldest first. */
  records: GachaRecord[];
}

export interface PendingImport {
  id: number;
  accounts: ImportPreviewAccount[];
}

const PREFS_KEY = 'pc.prefs';

interface Prefs {
  game?: GameId;
  selected?: Partial<Record<GameId, string>>;
  statsOptIn?: boolean;
}

function readPrefs(): Prefs {
  try {
    return JSON.parse(localStorage.getItem(PREFS_KEY) ?? '{}') as Prefs;
  } catch {
    return {};
  }
}

function writePrefs(s: AppState): void {
  try {
    const prefs: Prefs = { game: s.game, selected: s.selected, statsOptIn: s.statsOptIn };
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // ignore
  }
}

const prefs = typeof localStorage === 'undefined' ? {} : readPrefs();

let state: AppState = {
  ready: false,
  game: prefs.game && GAME_IDS.includes(prefs.game) ? prefs.game : 'hk4e',
  accounts: [],
  selected: prefs.selected ?? {},
  metas: {},
  globalStats: {},
  statsOptIn: prefs.statsOptIn ?? false,
  farm: [],
  toasts: [],
};

const listeners = new Set<() => void>();

function set(patch: Partial<AppState>): void {
  state = { ...state, ...patch };
  writePrefs(state);
  listeners.forEach((fn) => fn());
}

export function getState(): AppState {
  return state;
}

export function useStore<T>(selector: (s: AppState) => T): T {
  const [value, setValue] = useState(() => selector(state));
  useEffect(() => {
    const update = () => setValue(() => selector(state));
    listeners.add(update);
    update();
    return () => void listeners.delete(update);
  }, []);
  return value;
}

// --- Toasts ----------------------------------------------------------------------------------

let toastSeq = 0;

export function toast(kind: Toast['kind'], text: string, ttl = 5000): void {
  const item = { id: ++toastSeq, kind, text };
  set({ toasts: [...state.toasts, item] });
  setTimeout(() => set({ toasts: state.toasts.filter((x) => x.id !== item.id) }), ttl);
}

// --- Import confirmation ---------------------------------------------------------------------

let importSeq = 0;
const importResolvers = new Map<number, (ok: boolean) => void>();

/**
 * Show the import preview and wait for the user. Resolves true at once when nothing is new
 * (there is nothing to review), false when the user cancels.
 */
export function confirmImport(accounts: ImportPreviewAccount[]): Promise<boolean> {
  const withRecords = accounts.filter((a) => a.records.length);
  if (!withRecords.length) return Promise.resolve(true);
  // A newer request replaces one still open; the older one counts as cancelled.
  if (state.pendingImport) resolveImport(state.pendingImport.id, false);
  const id = ++importSeq;
  return new Promise((resolve) => {
    importResolvers.set(id, resolve);
    set({ pendingImport: { id, accounts: withRecords } });
  });
}

export function resolveImport(id: number, ok: boolean): void {
  const resolve = importResolvers.get(id);
  importResolvers.delete(id);
  if (state.pendingImport?.id === id) set({ pendingImport: undefined });
  resolve?.(ok);
}

/** Records in `merged` that `existing` did not hold. */
function newRecords(existing: GachaRecord[], merged: GachaRecord[]): GachaRecord[] {
  const ids = new Set(existing.map((r) => r.id));
  return merged.filter((r) => !ids.has(r.id));
}

// --- Lifecycle -------------------------------------------------------------------------------

export async function init(): Promise<void> {
  let accounts: Account[] = [];
  try {
    accounts = await storage.listAccounts();
  } catch (err) {
    console.error('[storage] IndexedDB unavailable', err);
  }
  // Drop expired AuthKey links (they're useless after ~24h and are the only sensitive value we keep).
  const now = Date.now();
  for (const acc of accounts) {
    if (acc.savedUrl && now - acc.savedUrl.savedAt > 24 * 3600 * 1000) {
      delete acc.savedUrl;
      void storage.putAccount(acc);
    }
  }
  let farm: FarmPlayer[] = [];
  try {
    farm = await listFarmPlayers();
  } catch {
    // farm storage unavailable: the farm page will say so when used
  }
  set({ accounts, farm, ready: true });
  void ensureMeta(state.game);
}

export async function ensureMeta(game: GameId): Promise<MetadataIndex> {
  const existing = state.metas[game];
  if (existing) return existing;
  const meta = await loadMetadata(game);
  set({ metas: { ...state.metas, [game]: meta } });
  return meta;
}

export async function ensureGlobalStats(game: GameId): Promise<void> {
  if (game in state.globalStats) return;
  set({ globalStats: { ...state.globalStats, [game]: null } });
  const { available, stats } = await fetchGlobalStats(game);
  set({ globalStats: { ...state.globalStats, [game]: stats ?? null }, statsAvailable: available });
}

export function setGame(game: GameId): void {
  set({ game });
  void ensureMeta(game);
}

export function selectAccount(game: GameId, key: string): void {
  set({ selected: { ...state.selected, [game]: key } });
}

export function setStatsOptIn(v: boolean): void {
  set({ statsOptIn: v });
}

export function accountsFor(s: AppState, game: GameId): Account[] {
  return s.accounts.filter((a) => a.game === game).sort((a, b) => b.updatedAt - a.updatedAt);
}

export function currentAccount(s: AppState, game: GameId = s.game): Account | undefined {
  const list = accountsFor(s, game);
  return list.find((a) => a.key === s.selected[game]) ?? list[0];
}

async function save(account: Account): Promise<void> {
  await storage.putAccount(account);
  const others = state.accounts.filter((a) => a.key !== account.key);
  set({ accounts: [...others, account] });
}

function blankAccount(game: GameId, uid: string, timezone: number, lang: string): Account {
  const now = Date.now();
  return { key: accountKey(game, uid), game, uid, timezone, lang, records: [], createdAt: now, updatedAt: now };
}

/** Newest stored record id for a pool, used to stop incremental fetches early. */
export function latestIdFor(game: GameId, uid: string, gachaTypes: string[]): string | undefined {
  const acc = state.accounts.find((a) => a.key === accountKey(game, uid));
  let best: string | undefined;
  for (const r of acc?.records ?? []) {
    // Spreadsheet rows carry derived ids that don't compare with real ones.
    if (r.source === 'excel') continue;
    if (gachaTypes.includes(r.gachaType) && (!best || compareId(r.id, best) > 0)) best = r.id;
  }
  return best;
}

export async function applyFetchResult(
  parsed: ParsedGachaUrl,
  url: string,
  result: FetchResult,
  lang: string,
): Promise<{ account: Account; added: number; cancelled?: boolean } | undefined> {
  if (!result.uid) return undefined;
  const key = accountKey(parsed.game, result.uid);
  const existing = state.accounts.find((a) => a.key === key);
  const tz = result.timezone ?? existing?.timezone ?? guessTimezone(parsed.game, result.uid);
  const base = existing ?? blankAccount(parsed.game, result.uid, tz, lang);
  const { records, added } = mergeRecords(base.records, result.records);
  const preview = { game: parsed.game, uid: result.uid, isNew: !existing, records: newRecords(base.records, records) };
  if (!(await confirmImport([preview]))) return { account: base, added: 0, cancelled: true };
  const now = Date.now();
  const account: Account = {
    ...base,
    timezone: tz,
    region: result.region ?? base.region,
    lang: base.lang || lang,
    records,
    updatedAt: now,
    lastFetchedAt: now,
    savedUrl: { url, savedAt: base.savedUrl?.url === url ? base.savedUrl.savedAt : now },
  };
  await save(account);
  selectAccount(parsed.game, key);
  return { account, added };
}

export async function applyImport(imported: ImportedAccount[]): Promise<{ accounts: number; added: number; cancelled?: boolean }> {
  let added = 0;
  // Merge in memory first (one file can hold the same UID twice), then save only once confirmed.
  const pending = new Map<string, { base: Account; isNew: boolean; records: GachaRecord[] }>();
  for (const imp of imported) {
    const key = accountKey(imp.game, imp.uid);
    const prev = pending.get(key);
    const existing = state.accounts.find((a) => a.key === key);
    const base = prev?.base ?? existing ?? blankAccount(imp.game, imp.uid, imp.timezone, imp.lang);
    const merged = mergeRecords(prev?.records ?? base.records, imp.records);
    pending.set(key, { base, isNew: !existing, records: merged.records });
  }
  const previews = [...pending.values()].map(({ base, isNew, records }) => ({
    game: base.game,
    uid: base.uid,
    isNew,
    records: newRecords(base.records, records),
  }));
  if (!(await confirmImport(previews))) return { accounts: 0, added: 0, cancelled: true };
  const now = Date.now();
  for (const { base, records } of pending.values()) {
    added += Math.max(0, records.length - base.records.length);
    await save({ ...base, records, updatedAt: now, lastImportedAt: now });
  }
  const first = imported[0];
  if (first) {
    selectAccount(first.game, accountKey(first.game, first.uid));
    setGame(first.game);
  }
  return { accounts: imported.length, added };
}

/** Restore from a cloud backup: merge every account, keeping the newest update timestamps. */
export async function applyBackup(accounts: Account[]): Promise<number> {
  let added = 0;
  for (const incoming of accounts) {
    const existing = state.accounts.find((a) => a.key === incoming.key);
    if (!existing) {
      await save(incoming);
      added += incoming.records.length;
      continue;
    }
    const merged = mergeRecords(existing.records, incoming.records);
    added += merged.added;
    await save({
      ...existing,
      records: merged.records,
      // Unchanged data keeps its timestamp so the cloud comparison doesn't call it "newer".
      updatedAt: merged.added ? Date.now() : existing.updatedAt,
      lastFetchedAt: Math.max(existing.lastFetchedAt ?? 0, incoming.lastFetchedAt ?? 0) || undefined,
      lastImportedAt: Math.max(existing.lastImportedAt ?? 0, incoming.lastImportedAt ?? 0) || undefined,
    });
  }
  return added;
}

export async function removeAccount(key: string): Promise<void> {
  await storage.deleteAccount(key);
  set({ accounts: state.accounts.filter((a) => a.key !== key) });
}

export async function renameAccount(key: string, nickname: string): Promise<void> {
  const acc = state.accounts.find((a) => a.key === key);
  if (acc) await save({ ...acc, nickname: nickname.trim() || undefined });
}

// --- Dreamsworld 農場 ---------------------------------------------------------------------------

export async function saveFarm(player: FarmPlayer): Promise<void> {
  await saveFarmPlayer(player);
  set({ farm: [...state.farm.filter((p) => p.id !== player.id), player] });
}

export async function removeFarm(id: string): Promise<void> {
  await deleteFarmPlayer(id);
  set({ farm: state.farm.filter((p) => p.id !== id) });
}

/** Restore farm players from a backup; `skipId` is a player who just deleted their data. */
export async function applyFarmBackup(players: FarmPlayer[] | undefined, skipId?: string): Promise<number> {
  let added = 0;
  for (const incoming of players ?? []) {
    if (!incoming?.id || !Array.isArray(incoming.records) || incoming.id === skipId) continue;
    const merged = mergeFarmPlayer(state.farm.find((p) => p.id === incoming.id), incoming);
    if (merged.added || !state.farm.some((p) => p.id === incoming.id)) await saveFarm(merged.player);
    added += merged.added;
  }
  return added;
}

/** Everything a backup restores: HoYoverse accounts and farm players. */
export async function applyFullBackup(payload: { accounts: Account[]; farm?: FarmPlayer[] }): Promise<number> {
  return (await applyBackup(payload.accounts)) + (await applyFarmBackup(payload.farm));
}

/**
 * Back up to Google Drive using this device as the source of truth, replacing the cloud copy.
 * Never restore or merge cloud records into local state as a side effect of backing up.
 * `dropFarmId` removes one farm player from the cloud too ("delete my data").
 */
export async function backupToDrive(opts: { dropFarmId?: string } = {}): Promise<Awaited<ReturnType<typeof uploadBackup>>> {
  return uploadBackup(state.accounts, state.farm.filter((p) => p.id !== opts.dropFarmId));
}

/**
 * Automatically back up to Google Drive after an import or URL fetch when Google Drive is bound.
 * If not bound (or not configured), skips silently without prompting or redirecting.
 */
export async function autoBackupAfterImport(): Promise<boolean> {
  if (!config.googleClientId) return false;
  try {
    const connected = await isConnected();
    if (!connected) return false;
    const info = await backupToDrive();
    toast('success', t('drive.autoUploaded', { date: formatDate(Date.parse(info.modifiedTime)) }));
    return true;
  } catch (err) {
    if (err instanceof NotConnectedError) return false;
    const e = err as Error;
    if (e?.name === 'AbortError' || /popup_closed|popup_failed_to_open|access_denied/.test(e?.message ?? '')) return false;
    toast('error', t('drive.error', { msg: e.message }), 8000);
    return false;
  }
}

/** Farm page on a new device: bring this player's records back from Drive, quietly. */
export async function restoreFarmFromDrive(id: string): Promise<number> {
  if (!config.googleClientId) return 0;
  try {
    if (!(await isConnected())) return 0;
    const cloud = await downloadBackup(() => null);
    return await applyFarmBackup(cloud?.farm?.filter((p) => p.id === id));
  } catch {
    return 0;
  }
}

/** "Delete my data" also takes this player out of the Drive backup, if one is connected. */
export async function removeFarmEverywhere(id: string): Promise<void> {
  await removeFarm(id);
  if (!config.googleClientId) return;
  try {
    if (await isConnected()) await backupToDrive({ dropFarmId: id });
  } catch {
    // Not connected or offline: the local copy is gone; the cloud copy is the player's own file.
  }
}
