import type { ParsedGachaUrl } from './authkey';
import { normaliseGachaType, normaliseRank } from './games';
import type { MetadataIndex } from './metadata';
import { compareId } from './pity';
import type { GachaRecord, GameId, PoolRule } from './types';

/** Raw item as returned by getGachaLog. All fields are strings; some may be empty. */
export interface ApiGachaItem {
  uid: string;
  gacha_type: string;
  gacha_id?: string;
  item_id?: string;
  count?: string;
  time: string;
  name?: string;
  lang?: string;
  item_type?: string;
  rank_type?: string;
  id: string;
}

interface ApiResponse {
  retcode: number;
  message: string;
  data: null | { list: ApiGachaItem[]; region?: string; region_time_zone?: number };
}

export type GachaApiErrorCode =
  | 'authkey-expired'
  | 'authkey-invalid'
  | 'too-frequent'
  | 'network'
  | 'proxy'
  | 'unknown';

export class GachaApiError extends Error {
  constructor(
    readonly code: GachaApiErrorCode,
    message: string,
    readonly retcode?: number,
  ) {
    super(message);
    this.name = 'GachaApiError';
  }
}

export interface FetchProgress {
  poolId: string;
  page: number;
  fetched: number;
}

export interface FetchOptions {
  parsed: ParsedGachaUrl;
  meta: MetadataIndex;
  /** Language for item names in the response. */
  lang: string;
  /** Called once the UID is known; return the newest stored record id for the pool to stop early. */
  latestKnownId?: (uid: string, pool: PoolRule) => string | undefined;
  onProgress?: (p: FetchProgress) => void;
  signal?: AbortSignal;
  /** Overridable for tests. */
  request?: (body: ProxyRequest) => Promise<ApiResponse>;
  delayMs?: number;
}

export interface ProxyRequest {
  game: GameId;
  server: ParsedGachaUrl['server'];
  endpoint: 'standard' | 'collab';
  params: Record<string, string>;
}

export interface FetchResult {
  uid: string | undefined;
  region?: string;
  timezone?: number;
  records: GachaRecord[];
}

const PAGE_SIZE = '20';
const MAX_RETRIES = 3;

async function defaultRequest(body: ProxyRequest, signal?: AbortSignal): Promise<ApiResponse> {
  let res: Response;
  try {
    res = await fetch('/api/gacha-log', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal,
    });
  } catch (err) {
    if ((err as Error).name === 'AbortError') throw err;
    throw new GachaApiError('network', (err as Error).message);
  }
  if (!res.ok) throw new GachaApiError('proxy', `HTTP ${res.status}`);
  return (await res.json()) as ApiResponse;
}

const sleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    const t = setTimeout(resolve, ms);
    signal?.addEventListener('abort', () => {
      clearTimeout(t);
      reject(new DOMException('Aborted', 'AbortError'));
    });
  });

export function toRecord(game: GameId, item: ApiGachaItem, meta: MetadataIndex, fetchedType?: string): GachaRecord {
  // ZZZ: trust the channel we asked for rather than the per-record value.
  const gachaType = game === 'nap' && fetchedType ? fetchedType : normaliseGachaType(game, item.gacha_type);
  let itemId = item.item_id ?? '';
  if (!itemId && item.name) itemId = meta.itemIdByName(item.name) ?? '';
  const metaItem = itemId ? meta.item(itemId) : undefined;
  const rank = item.rank_type ? normaliseRank(game, item.rank_type) : (metaItem?.r ?? 3);
  const record: GachaRecord = {
    id: item.id,
    uid: item.uid,
    gachaType,
    itemId,
    name: item.name || metaItem?.n.en || itemId,
    itemType: item.item_type ?? '',
    rank,
    time: item.time,
  };
  if (item.gacha_id) record.gachaId = item.gacha_id;
  if (item.count && item.count !== '1') record.count = item.count;
  if (item.lang) record.lang = item.lang;
  return record;
}

/** Fetch every pool of a game through the /api/gacha-log proxy, newest first, page by page. */
export async function fetchGachaLog(opts: FetchOptions): Promise<FetchResult> {
  const { parsed, meta, signal } = opts;
  const game = parsed.game;
  const def = meta.definition;
  const request = opts.request ?? ((b: ProxyRequest) => defaultRequest(b, signal));
  const delay = opts.delayMs ?? 350;
  const records: GachaRecord[] = [];
  let uid: string | undefined;
  let region: string | undefined;
  let timezone: number | undefined;

  for (const pool of def.pools) {
    for (const fetchType of pool.fetchTypes) {
      let endId = '0';
      let page = 1;
      let stopAt: string | undefined;
      let stopResolved = false;
      for (;;) {
        signal?.throwIfAborted();
        const params: Record<string, string> = {
          ...parsed.params,
          lang: opts.lang,
          [def.gachaTypeParam]: fetchType,
          [def.initTypeParam]: fetchType,
          page: String(page),
          size: PAGE_SIZE,
          end_id: endId,
        };
        const body: ProxyRequest = { game, server: parsed.server, endpoint: pool.endpoint ?? 'standard', params };
        const res = await requestWithRetry(request, body, delay, signal);
        const list = res.data?.list ?? [];
        region ??= res.data?.region;
        if (typeof res.data?.region_time_zone === 'number') timezone ??= res.data.region_time_zone;
        if (!list.length) break;
        uid ??= list[0]!.uid;
        if (!stopResolved) {
          stopAt = opts.latestKnownId?.(uid, pool);
          stopResolved = true;
        }
        let reachedKnown = false;
        for (const item of list) {
          if (stopAt && compareId(item.id, stopAt) <= 0) {
            reachedKnown = true;
            break;
          }
          records.push(toRecord(game, item, meta, fetchType));
        }
        opts.onProgress?.({ poolId: pool.id, page, fetched: records.length });
        if (reachedKnown || list.length < Number(PAGE_SIZE)) break;
        endId = list.at(-1)!.id;
        page += 1;
        await sleep(delay, signal);
      }
      await sleep(delay, signal);
    }
  }
  return { uid, region, timezone, records };
}

async function requestWithRetry(
  request: (b: ProxyRequest) => Promise<ApiResponse>,
  body: ProxyRequest,
  delay: number,
  signal?: AbortSignal,
): Promise<ApiResponse> {
  for (let attempt = 0; ; attempt++) {
    const res = await request(body);
    if (res.retcode === 0) return res;
    const msg = res.message ?? '';
    if (res.retcode === -101 || /authkey timeout|auth key timeout/i.test(msg)) {
      throw new GachaApiError('authkey-expired', msg, res.retcode);
    }
    if (res.retcode === -100 || /authkey/i.test(msg)) throw new GachaApiError('authkey-invalid', msg, res.retcode);
    if (res.retcode === -110 && attempt < MAX_RETRIES) {
      await sleep(delay * 4 * (attempt + 1), signal);
      continue;
    }
    throw new GachaApiError(res.retcode === -110 ? 'too-frequent' : 'unknown', msg, res.retcode);
  }
}
