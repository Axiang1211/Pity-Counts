export interface Env {
  ASSETS: Fetcher;
  STATS_DB?: D1Database;
  METADATA?: KVNamespace;
  /** Optional; when unset a random pepper is generated and stored in D1. */
  STATS_PEPPER?: string;
  /**
   * Google OAuth client secret (Worker secret). Enables the server-side Google connection that
   * keeps an encrypted refresh token in an HttpOnly cookie; without it the site falls back to
   * the browser-only popup flow.
   */
  GOOGLE_CLIENT_SECRET?: string;
  /**
   * Dreamsworld 農場 integration. DISCORD_CLIENT_ID (plain variable) and DISCORD_CLIENT_SECRET
   * (secret) are the Discord application used for "Log in with Discord"; DREAMSWORLD_API_KEY
   * (secret, dwf_…) is the read-only gacha-history key. The feature hides itself until all
   * three are set.
   */
  DISCORD_CLIENT_ID?: string;
  DISCORD_CLIENT_SECRET?: string;
  DREAMSWORLD_API_KEY?: string;
  /** Workers rate-limit binding shared by every player (the farm allows 120 calls/min per key). */
  FARM_API_LIMITER?: RateLimit;
  /** Optional comma-separated extra origins allowed to call /api/*. */
  ALLOWED_ORIGINS?: string;
}

export function json(body: unknown, init: ResponseInit = {}): Response {
  const headers = new Headers(init.headers);
  headers.set('content-type', 'application/json; charset=utf-8');
  if (!headers.has('cache-control')) headers.set('cache-control', 'no-store');
  return new Response(JSON.stringify(body), { ...init, headers });
}

export function error(status: number, code: string): Response {
  return json({ error: code }, { status });
}

/**
 * Only our own pages (and explicitly configured origins) may use the API, so the gacha
 * proxy can't be borrowed by third-party sites. Requests without an Origin header (curl,
 * server-to-server) are allowed for GETs only.
 */
export function originAllowed(request: Request, env: Env): boolean {
  const origin = request.headers.get('origin');
  if (!origin) return request.method === 'GET' || request.method === 'HEAD';
  if (origin === new URL(request.url).origin) return true;
  const extra = (env.ALLOWED_ORIGINS ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  return extra.includes(origin);
}

export async function readJson<T>(request: Request, maxBytes: number): Promise<T | undefined> {
  const len = Number(request.headers.get('content-length') ?? '0');
  if (len > maxBytes) return undefined;
  const text = await request.text();
  if (text.length > maxBytes) return undefined;
  try {
    return JSON.parse(text) as T;
  } catch {
    return undefined;
  }
}
