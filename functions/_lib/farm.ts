import type { Env } from './env';
import { cookie, readCookie, seal, unseal } from './seal';

/**
 * Dreamsworld 農場 (dcplay.dreamsworld.top) gacha history.
 *
 * The farm API answers for any account to whoever holds the key, so who a request is for is
 * decided here and only here: the Discord user id comes from our own Discord OAuth login,
 * sealed into an HttpOnly cookie, and is the only id this server ever queries. The API key
 * (DREAMSWORLD_API_KEY) never leaves the Worker.
 */
export const FARM_API = 'https://dcplay.dreamsworld.top/api/v1/gacha_history';
export const SESSION_COOKIE = 'pc_farm';
export const STATE_COOKIE = 'pc_farm_state';
export const COOKIE_PATH = '/api/farm';
export const SESSION_MAX_AGE = 180 * 24 * 3600;
const SESSION_PURPOSE = 'farm-discord-session';

/** Same player, automatic sync: at most one upstream fetch per 5 minutes. */
export const AUTO_INTERVAL_MS = 5 * 60_000;
/** Same player, "refresh" button: at most once per 30 seconds. */
export const REFRESH_INTERVAL_MS = 30_000;
/**
 * How long an edge data centre keeps a player's fetched records (the incremental-sync base).
 * "Delete my data" clears the player's own data centre at once; copies elsewhere expire by this.
 */
export const CACHE_TTL_S = 24 * 3600;
/** After a 401 the key is treated as revoked for this long, so we don't hammer the API. */
const KEY_REJECTED_TTL_S = 600;
const PER_PAGE = 100;
/** 90 days of heavy play is far below this; it only bounds a runaway loop. */
const MAX_PAGES = 60;

export function discordEnabled(env: Env): boolean {
  return !!(env.DISCORD_CLIENT_ID && env.DISCORD_CLIENT_SECRET);
}

/** Google sign-in reuses the site's Google OAuth client (same secret as Drive backup). */
export function googleEnabled(env: Env): boolean {
  return !!env.GOOGLE_CLIENT_SECRET;
}

export function farmEnabled(env: Env): boolean {
  return !!env.DREAMSWORLD_API_KEY && (discordEnabled(env) || googleEnabled(env));
}

// ---------------------------------------------------------------------------------------------
// Session

/**
 * Who is logged in. Discord players are looked up by their Discord id, Google players by their
 * Google-verified email — in both cases only ever the identity this server verified itself.
 */
export type FarmSession =
  | { provider: 'discord'; id: string; name: string; avatar: string | null }
  | { provider: 'google'; id: string; email: string; name: string; avatar: string | null };

function sessionSecret(env: Env): string | undefined {
  return env.DISCORD_CLIENT_SECRET || env.GOOGLE_CLIENT_SECRET;
}

export async function sealSession(env: Env, s: FarmSession): Promise<string> {
  return seal(sessionSecret(env)!, SESSION_PURPOSE, JSON.stringify(s));
}

export async function readSession(request: Request, env: Env): Promise<FarmSession | undefined> {
  const sealed = readCookie(request, SESSION_COOKIE);
  const secret = sessionSecret(env);
  if (!sealed || !secret) return undefined;
  const plain = await unseal(secret, SESSION_PURPOSE, sealed);
  if (!plain) return undefined;
  try {
    const s = JSON.parse(plain) as Partial<FarmSession> & { id?: string };
    // Cookies from before Google sign-in existed carry no provider: they are Discord sessions.
    if ((s.provider ?? 'discord') === 'discord') {
      return typeof s.id === 'string' && /^\d{5,25}$/.test(s.id) ? { provider: 'discord', id: s.id, name: s.name ?? '', avatar: s.avatar ?? null } : undefined;
    }
    const email = (s as { email?: string }).email;
    return s.provider === 'google' && typeof email === 'string' && email.includes('@')
      ? { provider: 'google', id: `g:${email}`, email, name: s.name ?? '', avatar: s.avatar ?? null }
      : undefined;
  } catch {
    return undefined;
  }
}

/** The farm API lookup for a session: Discord id or verified email. */
export function lookupFor(s: FarmSession): Record<string, string> {
  return s.provider === 'google' ? { email: s.email } : { user_id: s.id };
}

/** Public avatar URL for the page (Discord CDN or the Google profile picture). */
export function avatarUrl(s: FarmSession): string | null {
  if (s.provider === 'google') return s.avatar && s.avatar.startsWith('https://lh3.googleusercontent.com/') ? s.avatar : null;
  return s.avatar && /^\w+$/.test(s.avatar) ? `https://cdn.discordapp.com/avatars/${s.id}/${s.avatar}.png?size=64` : null;
}

export function farmCookie(name: string, value: string, maxAge: number): string {
  return cookie(name, value, COOKIE_PATH, maxAge);
}

export function farmRedirectUri(request: Request): string {
  return `${new URL(request.url).origin}/api/farm/callback`;
}

// ---------------------------------------------------------------------------------------------
// Records

export interface FarmRecord {
  id: number;
  /** Server time, GMT+8, "YYYY-MM-DD HH:mm:ss". */
  time: string;
  stars: number;
  /** Pulls since the previous 5★ (this pull included), as counted by the game server. */
  pullNo5: number | null;
  /** Pulls since the previous 4★-or-better (this pull included). */
  pullNo4: number | null;
  batchId: string | null;
  itemKey: string;
  name: string;
  /** Item category, when the API provides one. */
  kind: string | null;
}

type Raw = Record<string, unknown>;

const num = (v: unknown): number | null => {
  const n = typeof v === 'string' && v.trim() !== '' ? Number(v) : typeof v === 'number' ? v : NaN;
  return Number.isFinite(n) ? n : null;
};
const str = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : typeof v === 'number' ? String(v) : null);

/** Normalise one API row; tolerant of naming so a field rename upstream doesn't break the page. */
export function normaliseRecord(r: Raw): FarmRecord | undefined {
  const id = num(r.id);
  const stars = num(r.stars ?? r.star ?? r.rarity);
  const time = str(r.time ?? r.created_at ?? r.pulled_at);
  if (id === null || stars === null || !time) return undefined;
  const itemKey = str(r.item_key ?? r.key) ?? '';
  return {
    id,
    time: time.replace('T', ' ').slice(0, 19),
    stars,
    pullNo5: num(r.pull_no5),
    pullNo4: num(r.pull_no4),
    batchId: str(r.batch_id),
    itemKey,
    name: str(r.item_name ?? r.name ?? r.item) ?? itemKey,
    kind: str(r.item_type ?? r.category ?? r.type),
  };
}

/** Rows and "is there another page" from one API response body. */
export function parsePage(body: unknown, page: number): { rows: FarmRecord[]; hasMore: boolean } {
  const b = (body ?? {}) as Raw;
  const list = [b.records, b.data, b.items, b.history, b.results].find(Array.isArray) as Raw[] | undefined;
  const rows = (list ?? []).map(normaliseRecord).filter((r): r is FarmRecord => !!r);
  const p = (b.pagination ?? b.meta ?? {}) as Raw;
  const hasMore = (b.has_more ?? p.has_more ?? b.has_next ?? p.has_next) as boolean | undefined;
  if (typeof hasMore === 'boolean') return { rows, hasMore };
  const totalPages = num(b.total_pages ?? p.total_pages ?? b.pages ?? p.pages);
  if (totalPages !== null) return { rows, hasMore: page < totalPages };
  return { rows, hasMore: (list?.length ?? 0) >= PER_PAGE };
}

/** Newest first, one row per id. */
export function mergeFarm(a: FarmRecord[], b: FarmRecord[]): FarmRecord[] {
  const byId = new Map<number, FarmRecord>();
  for (const r of [...b, ...a]) byId.set(r.id, r);
  return [...byId.values()].sort((x, y) => y.id - x.id);
}

// ---------------------------------------------------------------------------------------------
// Upstream

export type SyncStatus = 'ok' | 'no-data' | 'maintenance' | 'unavailable' | 'busy';

/** 'rejected' = the API refused our key (401/403); shown to players as 'unavailable'. */
type Failure = Exclude<SyncStatus, 'ok'> | 'rejected';
type PageResult = { status: 'ok'; rows: FarmRecord[]; hasMore: boolean } | { status: Failure };

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function fetchPage(env: Env, who: Record<string, string>, page: number, retried = false): Promise<PageResult> {
  // One key serves every player: stay under the API's 120 requests/minute in total.
  if (env.FARM_API_LIMITER) {
    const { success } = await env.FARM_API_LIMITER.limit({ key: 'dreamsworld-api' });
    if (!success) return { status: 'busy' };
  }
  const url = new URL(FARM_API);
  url.search = new URLSearchParams({ ...who, page: String(page), per_page: String(PER_PAGE) }).toString();
  let res: Response;
  try {
    res = await fetch(url, { headers: { authorization: `Bearer ${env.DREAMSWORLD_API_KEY}`, accept: 'application/json' } });
  } catch {
    return { status: 'unavailable' };
  }
  if (res.status === 429) {
    if (retried) return { status: 'busy' };
    const after = Number(res.headers.get('retry-after'));
    await sleep(Math.min(10, Math.max(5, Number.isFinite(after) ? after : 6)) * 1000);
    return fetchPage(env, who, page, true);
  }
  if (res.status === 404) return page === 1 ? { status: 'no-data' } : { status: 'ok', rows: [], hasMore: false };
  if (res.status === 401 || res.status === 403) {
    // Shows up in Workers Logs (observability) for the administrator.
    console.error(`[farm] Dreamsworld API rejected the key (HTTP ${res.status}); check DREAMSWORLD_API_KEY`);
    return { status: 'rejected' };
  }
  if (res.status === 503) return { status: 'maintenance' };
  if (!res.ok) return { status: 'unavailable' };
  try {
    return { status: 'ok', ...parsePage(await res.json(), page) };
  } catch {
    return { status: 'unavailable' };
  }
}

/**
 * Pages newest → oldest until reaching a record we already have (`knownMaxId`), so a routine
 * sync costs one request. All-or-nothing: a failure part-way returns the error, never a
 * partial list that would leave a gap behind a newer max id.
 */
export async function fetchSince(
  env: Env,
  who: Record<string, string>,
  knownMaxId: number | null,
): Promise<{ status: 'ok'; rows: FarmRecord[] } | { status: Failure }> {
  const rows: FarmRecord[] = [];
  for (let page = 1; page <= MAX_PAGES; page++) {
    const r = await fetchPage(env, who, page);
    if (r.status !== 'ok') return r.status === 'no-data' && knownMaxId !== null ? { status: 'ok', rows } : r;
    let reachedKnown = false;
    for (const row of r.rows) {
      if (knownMaxId !== null && row.id <= knownMaxId) reachedKnown = true;
      else rows.push(row);
    }
    if (reachedKnown || !r.hasMore || r.rows.length === 0) break;
  }
  return { status: 'ok', rows };
}

// ---------------------------------------------------------------------------------------------
// Edge cache (Cloudflare Cache API, per data centre)

export interface FarmCacheEntry {
  v: 1;
  fetchedAt: number;
  status: 'ok' | 'no-data';
  /** Newest first. */
  records: FarmRecord[];
}

function edgeCache(): Cache | undefined {
  return (globalThis as { caches?: { default?: Cache } }).caches?.default;
}

function cacheUrl(request: Request, name: string): string {
  return `${new URL(request.url).origin}/__farm-cache/v1/${name}`;
}

/** Cache key per player: a hash, so the Discord id itself never appears in a URL. */
export async function playerKey(userId: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`farm-player:${userId}`));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function readCache(request: Request, name: string): Promise<FarmCacheEntry | undefined> {
  const res = await edgeCache()?.match(cacheUrl(request, name));
  if (!res) return undefined;
  try {
    const entry = (await res.json()) as FarmCacheEntry;
    return entry.v === 1 ? entry : undefined;
  } catch {
    return undefined;
  }
}

async function writeCache(request: Request, name: string, body: unknown, ttl: number): Promise<void> {
  await edgeCache()?.put(
    cacheUrl(request, name),
    new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json', 'cache-control': `max-age=${ttl}` } }),
  );
}

export async function deleteCache(request: Request, userId: string): Promise<void> {
  await edgeCache()?.delete(cacheUrl(request, await playerKey(userId)));
}

// ---------------------------------------------------------------------------------------------
// Sync

export interface SyncResult {
  status: SyncStatus;
  /** Records newer than the client's `since`, newest first. */
  records: FarmRecord[];
  /** When the data was last fetched from the farm (ms), or null if never. */
  fetchedAt: number | null;
  /** Refresh was refused by the 30 s limit; seconds until it is allowed. */
  retryAfter?: number;
}

export async function syncPlayer(request: Request, env: Env, session: FarmSession, opts: { since: number | null; refresh: boolean }): Promise<SyncResult> {
  const now = Date.now();
  const key = await playerKey(session.id);
  const cached = await readCache(request, key);
  const pick = (entry: FarmCacheEntry | undefined) => (entry?.records ?? []).filter((r) => opts.since === null || r.id > opts.since);

  if (cached) {
    const age = now - cached.fetchedAt;
    const minAge = opts.refresh ? REFRESH_INTERVAL_MS : AUTO_INTERVAL_MS;
    if (age < minAge) {
      const retryAfter = opts.refresh ? Math.ceil((REFRESH_INTERVAL_MS - age) / 1000) : undefined;
      return { status: cached.status, records: pick(cached), fetchedAt: cached.fetchedAt, ...(retryAfter ? { retryAfter } : {}) };
    }
  }

  if (await readCache(request, 'key-rejected')) {
    return { status: 'unavailable', records: pick(cached), fetchedAt: cached?.fetchedAt ?? null };
  }

  const known = cached?.records.length ? cached.records[0]!.id : null;
  const result = await fetchSince(env, lookupFor(session), known);
  if (result.status === 'ok' || result.status === 'no-data') {
    const entry: FarmCacheEntry = {
      v: 1,
      fetchedAt: now,
      status: result.status === 'ok' && (result.rows.length || cached?.records.length) ? 'ok' : 'no-data',
      records: mergeFarm(cached?.records ?? [], result.status === 'ok' ? result.rows : []),
    };
    await writeCache(request, key, entry, CACHE_TTL_S);
    return { status: entry.status, records: pick(entry), fetchedAt: now };
  }
  if (result.status === 'rejected') {
    await writeCache(request, 'key-rejected', { v: 1, fetchedAt: now, status: 'ok', records: [] }, KEY_REJECTED_TTL_S);
  }
  // The farm is down, busy or refusing us: keep serving what we have.
  const status = result.status === 'rejected' ? 'unavailable' : result.status;
  return { status, records: pick(cached), fetchedAt: cached?.fetchedAt ?? null };
}
