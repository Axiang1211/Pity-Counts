import { error, json, originAllowed, readJson, type Env } from '../_lib/env';

/**
 * Stateless relay to HoYoverse's gacha-log API. Browsers can't call it directly (no CORS),
 * so the page posts the AuthKey parameters here and we forward one page per request.
 *
 * Security:
 *  - The upstream URL is chosen from a fixed table — callers can't make us fetch anything else.
 *  - Only whitelisted query parameters are forwarded.
 *  - Nothing is logged or stored; responses are `no-store`.
 */
const ENDPOINTS: Record<string, Record<string, Partial<Record<string, string>>>> = {
  hk4e: {
    cn: { standard: 'https://public-operation-hk4e.mihoyo.com/gacha_info/api/getGachaLog' },
    global: { standard: 'https://public-operation-hk4e-sg.hoyoverse.com/gacha_info/api/getGachaLog' },
  },
  hkrpg: {
    cn: {
      standard: 'https://public-operation-hkrpg.mihoyo.com/common/hkrpg_gacha_record/api/getGachaLog',
      collab: 'https://public-operation-hkrpg.mihoyo.com/common/hkrpg_gacha_record/api/getLdGachaLog',
    },
    global: {
      standard: 'https://public-operation-hkrpg-sg.hoyoverse.com/common/hkrpg_gacha_record/api/getGachaLog',
      collab: 'https://public-operation-hkrpg-sg.hoyoverse.com/common/hkrpg_gacha_record/api/getLdGachaLog',
    },
  },
  nap: {
    cn: { standard: 'https://public-operation-nap.mihoyo.com/common/gacha_record/api/getGachaLog' },
    global: { standard: 'https://public-operation-nap-sg.hoyoverse.com/common/gacha_record/api/getGachaLog' },
  },
};

const ALLOWED_PARAMS = new Set([
  'authkey_ver',
  'sign_type',
  'auth_appid',
  'authkey',
  'lang',
  'game_biz',
  'region',
  'plat_type',
  'device_type',
  'win_mode',
  'game_version',
  'gacha_type',
  'init_type',
  'default_gacha_type',
  'real_gacha_type',
  'init_log_gacha_base_type',
  'page',
  'size',
  'end_id',
]);

interface Body {
  game?: unknown;
  server?: unknown;
  endpoint?: unknown;
  params?: unknown;
}

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  if (!originAllowed(request, env)) return error(403, 'origin-not-allowed');
  const body = await readJson<Body>(request, 8 * 1024);
  if (!body) return error(400, 'bad-json');
  const { game, server, endpoint, params } = body;
  if (typeof game !== 'string' || typeof server !== 'string' || typeof endpoint !== 'string') {
    return error(400, 'bad-request');
  }
  const base = ENDPOINTS[game]?.[server]?.[endpoint];
  if (!base) return error(400, 'unknown-endpoint');
  if (!params || typeof params !== 'object') return error(400, 'bad-params');

  const url = new URL(base);
  for (const [k, v] of Object.entries(params as Record<string, unknown>)) {
    if (!ALLOWED_PARAMS.has(k) || typeof v !== 'string' || v.length > 4096) continue;
    url.searchParams.set(k, v);
  }
  if (!url.searchParams.get('authkey')) return error(400, 'missing-authkey');
  const size = Number(url.searchParams.get('size') ?? '20');
  if (!Number.isInteger(size) || size < 1 || size > 20) url.searchParams.set('size', '20');

  let upstream: Response;
  try {
    upstream = await fetch(url.toString(), {
      headers: { accept: 'application/json' },
      cf: { cacheTtl: 0, cacheEverything: false },
    });
  } catch {
    return error(502, 'upstream-unreachable');
  }
  if (!upstream.ok) return error(502, `upstream-http-${upstream.status}`);
  const text = await upstream.text();
  try {
    return json(JSON.parse(text));
  } catch {
    return error(502, 'upstream-bad-json');
  }
};

export const onRequest: PagesFunction<Env> = () => error(405, 'method-not-allowed');
