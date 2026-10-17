import type { GameId } from './types';

export type Server = 'cn' | 'global';

export interface ParsedGachaUrl {
  game: GameId;
  server: Server;
  /** Query parameters to forward (authkey, authkey_ver, sign_type, game_biz, region, lang, …). */
  params: Record<string, string>;
}

export type GachaUrlErrorCode = 'no-url' | 'no-authkey' | 'unknown-game';

export class GachaUrlError extends Error {
  constructor(readonly code: GachaUrlErrorCode) {
    super(code);
    this.name = 'GachaUrlError';
  }
}

/** Parameters that identify the session. Everything else is rebuilt per request. */
const KEEP_PARAMS = [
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
] as const;

/**
 * Pull the most recent gacha-log link out of arbitrary pasted text (a PowerShell result, a
 * captured request, a whole cache dump…). Returns the last match, which is the newest one in
 * webCaches output.
 */
const GACHA_URL_RE = /https:\/\/(?:(?!https:\/\/)[^\s"'<>\\\x00-\x1f])+?authkey=[^\s"'<>\\\x00-\x1f]+/g;

export function extractGachaUrl(text: string): string | undefined {
  const unescaped = text.replace(/\\+\//g, '/').replace(/\\+u0026/gi, '&');
  const matches = unescaped.match(GACHA_URL_RE);
  if (matches?.length) return matches.at(-1);
  if (/https%3A%2F%2F/i.test(unescaped)) {
    try {
      const decoded = decodeURIComponent(unescaped);
      const decMatches = decoded.match(GACHA_URL_RE);
      return decMatches?.at(-1);
    } catch {
      // Ignore malformed URI sequences
    }
  }
  return undefined;
}

function gameFromBiz(biz: string | undefined): GameId | undefined {
  if (!biz) return undefined;
  if (biz.startsWith('hk4e')) return 'hk4e';
  if (biz.startsWith('hkrpg')) return 'hkrpg';
  if (biz.startsWith('nap')) return 'nap';
  return undefined;
}

function gameFromUrl(url: URL): GameId | undefined {
  const s = url.hostname + url.pathname;
  if (/hkrpg/.test(s)) return 'hkrpg';
  if (/nap|zzz/.test(s)) return 'nap';
  if (/hk4e|genshin|gacha_info/.test(s)) return 'hk4e';
  return undefined;
}

export function parseGachaUrl(text: string): ParsedGachaUrl {
  const raw = extractGachaUrl(text.trim());
  if (!raw) throw new GachaUrlError(text.includes('authkey') ? 'no-authkey' : 'no-url');
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new GachaUrlError('no-url');
  }
  // The web page variant keeps its query after "#/log?…" on some versions.
  const query = new URLSearchParams(url.search);
  const hashQuery = url.hash.includes('?') ? url.hash.slice(url.hash.indexOf('?') + 1) : '';
  new URLSearchParams(hashQuery).forEach((v, k) => {
    if (!query.has(k)) query.set(k, v);
  });

  const authkey = query.get('authkey');
  if (!authkey) throw new GachaUrlError('no-authkey');

  const game = gameFromBiz(query.get('game_biz') ?? undefined) ?? gameFromUrl(url);
  if (!game) throw new GachaUrlError('unknown-game');

  const biz = query.get('game_biz') ?? '';
  const server: Server =
    biz.endsWith('_global') || /hoyoverse\.com$/.test(url.hostname) || /-sg\./.test(url.hostname)
      ? 'global'
      : 'cn';

  const params: Record<string, string> = {};
  for (const key of KEEP_PARAMS) {
    const v = query.get(key);
    if (v !== null && v !== '') params[key] = v;
  }
  return { game, server, params };
}

/** Rough sanity check used by the UI before saving. */
export function looksLikeGachaUrl(text: string): boolean {
  try {
    parseGachaUrl(text);
    return true;
  } catch {
    return false;
  }
}
