import type { FarmRecord, FarmStatus } from './farm';

/** Browser side of /api/farm/*. The API key never reaches the browser. */
export type FarmProvider = 'discord' | 'google';

export interface FarmMe {
  enabled: boolean;
  /** Which sign-in methods the server has configured. */
  providers?: Record<FarmProvider, boolean>;
  user: { id: string; provider: FarmProvider; name: string; avatarUrl: string | null } | null;
}

export interface FarmSync {
  status: FarmStatus;
  records: FarmRecord[];
  fetchedAt: number | null;
  retryAfter?: number;
}

export class FarmLoginRequired extends Error {}

export async function farmMe(): Promise<FarmMe> {
  const res = await fetch('/api/farm/me', { credentials: 'same-origin' });
  if (!res.ok) return { enabled: false, user: null };
  return (await res.json()) as FarmMe;
}

export async function farmSync(since: number | null, refresh: boolean): Promise<FarmSync> {
  const qs = new URLSearchParams();
  if (since !== null) qs.set('since', String(since));
  if (refresh) qs.set('refresh', '1');
  const res = await fetch(`/api/farm/gacha?${qs}`, { credentials: 'same-origin' });
  if (res.status === 401) throw new FarmLoginRequired();
  if (!res.ok) return { status: 'unavailable', records: [], fetchedAt: null };
  return (await res.json()) as FarmSync;
}

export async function farmLogout(): Promise<void> {
  await fetch('/api/farm/logout', { method: 'POST', credentials: 'same-origin' });
}

export async function farmDeleteServerData(): Promise<void> {
  const res = await fetch('/api/farm/delete', { method: 'POST', credentials: 'same-origin' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
}
