import { afterEach, describe, expect, it, vi } from 'vitest';
import { onRequestPost as gachaLog } from '../functions/api/gacha-log';
import { onRequestGet as statsGet, onRequestPost as statsPost } from '../functions/api/stats';
import { onRequest as middleware } from '../functions/_middleware';
import type { Env } from '../functions/_lib/env';

const ORIGIN = 'https://pity.example';

function ctx(request: Request, env: Partial<Env> = {}) {
  return { request, env: env as Env, waitUntil: () => {}, params: {}, data: {}, next: async () => new Response(), functionPath: '', passThroughOnException: () => {} } as unknown as EventContext<Env, string, Record<string, unknown>>;
}

function post(path: string, body: unknown, origin = ORIGIN) {
  return new Request(`${ORIGIN}${path}`, { method: 'POST', headers: { origin, 'content-type': 'application/json' }, body: JSON.stringify(body) });
}

afterEach(() => vi.unstubAllGlobals());

describe('/api/gacha-log', () => {
  const body = {
    game: 'hk4e',
    server: 'global',
    endpoint: 'standard',
    params: { authkey: 'k', gacha_type: '301', size: '500', evil: 'x', end_id: '0' },
  };

  it('forwards whitelisted params to the fixed upstream', async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ retcode: 0, data: { list: [] } })));
    vi.stubGlobal('fetch', fetchMock);
    const res = await gachaLog(ctx(post('/api/gacha-log', body)));
    expect(res.status).toBe(200);
    const url = new URL((fetchMock.mock.calls[0] as unknown as [string])[0]);
    expect(url.origin + url.pathname).toBe('https://public-operation-hk4e-sg.hoyoverse.com/gacha_info/api/getGachaLog');
    expect(url.searchParams.get('evil')).toBeNull();
    expect(url.searchParams.get('size')).toBe('20');
    expect(res.headers.get('cache-control')).toBe('no-store');
  });

  it('refuses unknown endpoints and foreign origins', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{"retcode":0}')));
    expect((await gachaLog(ctx(post('/api/gacha-log', { ...body, server: 'https://evil.example' })))).status).toBe(400);
    expect((await gachaLog(ctx(post('/api/gacha-log', body, 'https://other.site')))).status).toBe(403);
    expect((await gachaLog(ctx(post('/api/gacha-log', body, 'https://other.site'), { ALLOWED_ORIGINS: 'https://other.site' }))).status).not.toBe(403);
  });
});

class FakeD1 {
  rows: unknown[][] = [];
  settings = new Map<string, string>();
  prepare(sql: string) {
    const self = this;
    const stmt = (args: unknown[]) => ({
      sql,
      args,
      all: async () => ({ results: self.query(args[0] as string) }),
      run: async () => {
        if (sql.includes('INSERT OR IGNORE INTO settings') && !self.settings.has('stats_pepper')) self.settings.set('stats_pepper', args[0] as string);
        return {};
      },
      first: async () => (sql.includes('FROM settings') ? { value: self.settings.get('stats_pepper') } : null),
    });
    return { ...stmt([]), bind: (...args: unknown[]) => stmt(args) };
  }
  async batch(stmts: Array<{ sql: string; args: unknown[] }>) {
    for (const s of stmts) {
      if (!s.sql.startsWith('INSERT INTO contributions')) continue;
      this.rows = this.rows.filter((r) => !(r[0] === s.args[0] && r[1] === s.args[1] && r[2] === s.args[2]));
      this.rows.push(s.args);
    }
    return [];
  }
  query(game: string) {
    return this.rows
      .filter((r) => r[1] === game)
      .map((r) => ({ pool: r[2], pulls: r[3], five: r[4], pity_hist: r[5], wins: r[6], losses: r[7] }));
  }
}

describe('/api/stats', () => {
  const contribution = {
    game: 'hk4e',
    contributor: 'a'.repeat(64),
    pools: [{ pool: '301', pulls: 200, pityHist: [...new Array(59).fill(0), 1, ...new Array(19).fill(0), 1], wins: 1, losses: 1 }],
  };

  it('stores a hashed contributor and replaces on resubmit', async () => {
    const db = new FakeD1();
    const env = { STATS_DB: db as unknown as D1Database, STATS_PEPPER: 'pepper' };
    expect((await statsPost(ctx(post('/api/stats', contribution), env))).status).toBe(200);
    expect((await statsPost(ctx(post('/api/stats', contribution), env))).status).toBe(200);
    expect(db.rows).toHaveLength(1);
    expect(db.rows[0]![0]).not.toBe(contribution.contributor);
    expect(db.rows[0]![4]).toBe(2);
  });

  it('rejects inconsistent or malformed data', async () => {
    const env = { STATS_DB: new FakeD1() as unknown as D1Database, STATS_PEPPER: 'pepper' };
    const tooMany = { ...contribution, pools: [{ ...contribution.pools[0], pulls: 10 }] };
    expect((await statsPost(ctx(post('/api/stats', tooMany), env))).status).toBe(400);
    expect((await statsPost(ctx(post('/api/stats', { ...contribution, contributor: '812345678' }), env))).status).toBe(400);
    expect((await statsPost(ctx(post('/api/stats', contribution), {}))).status).toBe(503);
  });

  it('generates and reuses a pepper when no secret is configured', async () => {
    const db = new FakeD1();
    const env = { STATS_DB: db as unknown as D1Database };
    expect((await statsPost(ctx(post('/api/stats', contribution), env))).status).toBe(200);
    expect((await statsPost(ctx(post('/api/stats', contribution), env))).status).toBe(200);
    expect(db.settings.get('stats_pepper')).toMatch(/^[0-9a-f]{64}$/);
    expect(db.rows).toHaveLength(1);
  });

  it('reports itself disabled (not an error) when no D1 is bound', async () => {
    const res = await statsGet(ctx(new Request(`${ORIGIN}/api/stats?game=hk4e`), {}));
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ disabled: true });
  });

  it('aggregates per pool', async () => {
    const db = new FakeD1();
    const env = { STATS_DB: db as unknown as D1Database, STATS_PEPPER: 'pepper' };
    await statsPost(ctx(post('/api/stats', contribution), env));
    await statsPost(ctx(post('/api/stats', { ...contribution, contributor: 'b'.repeat(64) }), env));
    vi.stubGlobal('caches', { default: { match: async () => undefined, put: async () => {} } });
    const res = await statsGet(ctx(new Request(`${ORIGIN}/api/stats?game=hk4e`), env));
    const body = (await res.json()) as { pools: Record<string, { contributors: number; fiveStars: number; avgHist: number[] }> };
    expect(body.pools['301']!.contributors).toBe(2);
    expect(body.pools['301']!.fiveStars).toBe(4);
    expect(body.pools['301']!.avgHist[70]).toBe(2);
  });
});

describe('www redirect middleware', () => {
  const next = async () => new Response('page');
  const run = (url: string, method = 'GET') =>
    middleware({ ...ctx(new Request(url, { method })), next } as unknown as Parameters<typeof middleware>[0]);

  it('sends the bare host to www, keeping path and query', async () => {
    const res = await run('https://pitycounts.app.dreamsworld.top/#ignored');
    expect(res.status).toBe(301);
    const res2 = await run('http://PityCounts.app.dreamsworld.top/api/stats?game=hk4e');
    expect(res2.headers.get('location')).toBe('https://www.pitycounts.app.dreamsworld.top/api/stats?game=hk4e');
    expect((await run('https://pitycounts.app.dreamsworld.top/api/gacha-log', 'POST')).status).toBe(308);
  });

  it('upgrades plain http on the www host', async () => {
    const res = await run('http://www.pitycounts.app.dreamsworld.top/privacy?a=1');
    expect(res.status).toBe(301);
    expect(res.headers.get('location')).toBe('https://www.pitycounts.app.dreamsworld.top/privacy?a=1');
  });

  it('leaves www, previews and localhost alone', async () => {
    for (const u of ['https://www.pitycounts.app.dreamsworld.top/', 'https://abc.pity-counts.pages.dev/', 'http://127.0.0.1:8788/']) {
      expect(await (await run(u)).text()).toBe('page');
    }
  });
});
