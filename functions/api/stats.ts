import { error, json, originAllowed, readJson, type Env } from '../_lib/env';

/**
 * GET  /api/stats?game=hk4e  → site-wide aggregates (cached at the edge for 10 minutes)
 * POST /api/stats            → opt-in anonymous contribution (see src/core/stats.ts)
 */
const GAMES = new Set(['hk4e', 'hkrpg', 'nap']);
const MAX_POOLS = 12;
const MAX_HIST = 100;
const CACHE_SECONDS = 600;

interface PoolIn {
  pool: string;
  pulls: number;
  pityHist: number[];
  wins: number;
  losses: number;
}

const isCount = (n: unknown, max = 1_000_000): n is number => Number.isInteger(n) && (n as number) >= 0 && (n as number) <= max;

function validatePool(p: unknown): PoolIn | undefined {
  if (!p || typeof p !== 'object') return undefined;
  const { pool, pulls, pityHist, wins, losses } = p as Record<string, unknown>;
  if (typeof pool !== 'string' || !/^\d{1,4}$/.test(pool)) return undefined;
  if (!isCount(pulls) || !isCount(wins) || !isCount(losses)) return undefined;
  if (!Array.isArray(pityHist) || pityHist.length > MAX_HIST || !pityHist.every((n) => isCount(n))) return undefined;
  const hist = pityHist as number[];
  const five = hist.reduce((s, n) => s + n, 0);
  const spent = hist.reduce((s, n, i) => s + n * (i + 1), 0);
  // Internally consistent: can't have more 5★ pulls than pulls, nor more 50/50s than 5★.
  if (spent > pulls || wins + losses > five) return undefined;
  return { pool, pulls, pityHist: hist, wins, losses };
}

async function hmacHex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(message));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  if (!originAllowed(request, env)) return error(403, 'origin-not-allowed');
  if (!env.STATS_DB || !env.STATS_PEPPER) return error(503, 'stats-disabled');
  const body = await readJson<Record<string, unknown>>(request, 32 * 1024);
  if (!body) return error(400, 'bad-json');
  const { game, contributor, pools } = body;
  if (typeof game !== 'string' || !GAMES.has(game)) return error(400, 'bad-game');
  if (typeof contributor !== 'string' || !/^[0-9a-f]{64}$/.test(contributor)) return error(400, 'bad-contributor');
  if (!Array.isArray(pools) || pools.length > MAX_POOLS) return error(400, 'bad-pools');
  const valid = pools.map(validatePool);
  if (valid.some((p) => !p)) return error(400, 'bad-pool');

  const key = await hmacHex(env.STATS_PEPPER, contributor);
  const now = Math.floor(Date.now() / 1000);
  const stmt = env.STATS_DB.prepare(
    `INSERT INTO contributions (contributor, game, pool, pulls, five, pity_hist, wins, losses, updated_at)
     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)
     ON CONFLICT (contributor, game, pool) DO UPDATE SET
       pulls = excluded.pulls, five = excluded.five, pity_hist = excluded.pity_hist,
       wins = excluded.wins, losses = excluded.losses, updated_at = excluded.updated_at`,
  );
  await env.STATS_DB.batch(
    (valid as PoolIn[]).map((p) =>
      stmt.bind(key, game, p.pool, p.pulls, p.pityHist.reduce((s, n) => s + n, 0), JSON.stringify(p.pityHist), p.wins, p.losses, now),
    ),
  );
  return json({ ok: true });
};

interface Row {
  pool: string;
  pulls: number;
  five: number;
  pity_hist: string;
  wins: number;
  losses: number;
}

interface PoolOut {
  contributors: number;
  pulls: number;
  fiveStars: number;
  pityHist: number[];
  wins: number;
  losses: number;
  avgHist: number[];
}

export const onRequestGet: PagesFunction<Env> = async ({ request, env, waitUntil }) => {
  const game = new URL(request.url).searchParams.get('game') ?? '';
  if (!GAMES.has(game)) return error(400, 'bad-game');
  if (!env.STATS_DB) return error(503, 'stats-disabled');

  const cache = caches.default;
  const cacheKey = new Request(new URL(`/api/stats?game=${game}`, request.url).toString());
  const hit = await cache.match(cacheKey);
  if (hit) return hit;

  // Aggregated on read. Fine for tens of thousands of rows; switch to an incrementally
  // maintained summary table if the site outgrows that.
  const { results } = await env.STATS_DB.prepare(
    'SELECT pool, pulls, five, pity_hist, wins, losses FROM contributions WHERE game = ?1',
  )
    .bind(game)
    .all<Row>();

  const pools: Record<string, PoolOut> = {};
  for (const r of results) {
    const p = (pools[r.pool] ??= { contributors: 0, pulls: 0, fiveStars: 0, pityHist: [], wins: 0, losses: 0, avgHist: [] });
    p.contributors += 1;
    p.pulls += r.pulls;
    p.fiveStars += r.five;
    p.wins += r.wins;
    p.losses += r.losses;
    let hist: number[] = [];
    try {
      hist = JSON.parse(r.pity_hist) as number[];
    } catch {
      continue;
    }
    let spent = 0;
    hist.forEach((n, i) => {
      p.pityHist[i] = (p.pityHist[i] ?? 0) + n;
      spent += n * (i + 1);
    });
    if (r.five > 0) {
      const bucket = Math.round(spent / r.five);
      p.avgHist[bucket] = (p.avgHist[bucket] ?? 0) + 1;
    }
  }
  for (const p of Object.values(pools)) {
    p.pityHist = Array.from(p.pityHist, (n) => n ?? 0);
    p.avgHist = Array.from(p.avgHist, (n) => n ?? 0);
  }

  const res = json(
    { game, updatedAt: new Date().toISOString(), pools },
    { headers: { 'cache-control': `public, max-age=${CACHE_SECONDS}` } },
  );
  waitUntil(cache.put(cacheKey, res.clone()));
  return res;
};
