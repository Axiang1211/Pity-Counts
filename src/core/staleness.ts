import type { Account } from './types';

/** In-game history only goes back ~6 months. */
export const HISTORY_RETENTION_DAYS = 180;
export const WARN_AFTER_DAYS = 30;
export const DANGER_AFTER_DAYS = 150;
/** AuthKey links expire roughly 24 hours after they are generated. */
export const AUTHKEY_TTL_MS = 24 * 3600 * 1000;

export type StalenessLevel = 'fresh' | 'warn' | 'danger' | 'never';

export interface Staleness {
  level: StalenessLevel;
  /** Whole days since the last fetch / import. */
  days: number | null;
  /** Days left before the oldest un-backed-up pulls start disappearing in game. */
  daysUntilLoss: number | null;
}

const DAY = 24 * 3600 * 1000;

export function lastUpdate(account: Account): number | undefined {
  const t = Math.max(account.lastFetchedAt ?? 0, account.lastImportedAt ?? 0);
  return t || undefined;
}

export function staleness(account: Account | undefined, now = Date.now()): Staleness {
  const last = account && lastUpdate(account);
  if (!last) return { level: 'never', days: null, daysUntilLoss: null };
  const days = Math.floor((now - last) / DAY);
  const level: StalenessLevel = days >= DANGER_AFTER_DAYS ? 'danger' : days >= WARN_AFTER_DAYS ? 'warn' : 'fresh';
  return { level, days, daysUntilLoss: Math.max(0, HISTORY_RETENTION_DAYS - days) };
}

export function isAuthKeyExpired(savedAt: number, now = Date.now()): boolean {
  return now - savedAt >= AUTHKEY_TTL_MS;
}
