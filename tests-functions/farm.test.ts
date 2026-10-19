import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Env } from '../functions/_lib/env';
import { normaliseRecord, parsePage, readSession, sealSession } from '../functions/_lib/farm';
import { onRequestGet as googleCallback, readIdToken } from '../functions/api/farm/google/callback';
import { onRequestGet as googleLogin } from '../functions/api/farm/google/login';
import { seal } from '../functions/_lib/seal';
import { onRequestGet as callback } from '../functions/api/farm/callback';
import { onRequestPost as del } from '../functions/api/farm/delete';
import { onRequestGet as gacha } from '../functions/api/farm/gacha';
import { onRequestGet as login } from '../functions/api/farm/login';
import { onRequestGet as me } from '../functions/api/farm/me';

const W = 'https://www.pitycounts.app.dreamsworld.top';
const env = { DISCORD_CLIENT_ID: '123456789', DISCORD_CLIENT_SECRET: 'discord-secret', DREAMSWORLD_API_KEY: 'dwf_test' } as Env;
const ctx = (request: Request, e: Partial<Env> = env) =>
  ({ request, env: e, params: {}, waitUntil: () => {}, next: async () => new Response(), data: {} }) as unknown as EventContext<Env, string, Record<string, unknown>>;

/** In-memory stand-in for the Workers Cache API. */
class FakeCache {
  store = new Map<string, string>();
  async match(url: string) {
    const body = this.store.get(String(url));
    return body === undefined ? undefined : new Response(body);
  }
  async put(url: string, res: Response) {
    this.store.set(String(url), await res.text());
  }
  async delete(url: string) {
    return this.store.delete(String(url));
  }
}

let cache: FakeCache;
let now = Date.UTC(2026, 9, 18, 4, 0, 0);
beforeEach(() => {
  cache = new FakeCache();
  vi.stubGlobal('caches', { default: cache });
  vi.spyOn(Date, 'now').mockImplementation(() => now);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const row = (id: number, stars = 3, extra: Record<string, unknown> = {}) => ({
  id,
  time: '2026-10-17 12:00:00',
  stars,
  pull_no5: 10,
  pull_no4: 2,
  batch_id: 'b1',
  item_key: `item_${id}`,
  item_name: `物品${id}`,
  ...extra,
});

async function sessionCookie(id = '111122223333444455') {
  return `pc_farm=${encodeURIComponent(await sealSession(env, { provider: 'discord', id, name: 'Axiang', avatar: null }))}`;
}
const get = async (qs = '', cookie?: string, headers: Record<string, string> = {}) =>
  gacha(ctx(new Request(`${W}/api/farm/gacha${qs}`, { headers: { ...(cookie ? { cookie } : {}), ...headers } })));

describe('farm record parsing', () => {
  it('normalises API rows and skips broken ones', () => {
    expect(normaliseRecord(row(7, 5))).toEqual({
      id: 7,
      time: '2026-10-17 12:00:00',
      stars: 5,
      pullNo5: 10,
      pullNo4: 2,
      batchId: 'b1',
      itemKey: 'item_7',
      name: '物品7',
      kind: null,
    });
    expect(normaliseRecord({ id: 'x', stars: 3, time: 't' })).toBeUndefined();
    expect(normaliseRecord({ id: '8', stars: '4', time: '2026-10-17T01:02:03', item_key: 'k' })?.name).toBe('k');
  });

  it('reads the page list and paging from several shapes', () => {
    expect(parsePage({ ok: true, records: [row(1)], has_more: true }, 1).hasMore).toBe(true);
    expect(parsePage({ data: [row(1)], pagination: { page: 2, total_pages: 2 } }, 2).hasMore).toBe(false);
    expect(parsePage({ items: Array.from({ length: 100 }, (_, i) => row(i + 1)) }, 1).hasMore).toBe(true);
    expect(parsePage({ items: [row(1)] }, 1)).toMatchObject({ hasMore: false, rows: [{ id: 1 }] });
  });
});

describe('Discord login', () => {
  it('is off until every secret is configured', async () => {
    expect((await login(ctx(new Request(`${W}/api/farm/login`), {}))).status).toBe(503);
    expect(await (await me(ctx(new Request(`${W}/api/farm/me`), { DISCORD_CLIENT_ID: '1' }))).json()).toMatchObject({ enabled: false, user: null });
  });

  it('asks Discord for "identify" only, with a state cookie', async () => {
    const res = await login(ctx(new Request(`${W}/api/farm/login?return=%2Ffarm`)));
    const to = new URL(res.headers.get('location')!);
    expect(to.origin + to.pathname).toBe('https://discord.com/oauth2/authorize');
    expect(to.searchParams.get('scope')).toBe('identify');
    expect(to.searchParams.get('redirect_uri')).toBe(`${W}/api/farm/callback`);
    expect(res.headers.getSetCookie()[0]).toMatch(/^pc_farm_state=.*Path=\/api\/farm; .*HttpOnly; Secure/);
  });

  it('callback seals the Discord id into the session and revokes the Discord token', async () => {
    const state = `pc_farm_state=${encodeURIComponent('s1|/farm')}`;
    const bad = await callback(ctx(new Request(`${W}/api/farm/callback?state=zz&code=c`, { headers: { cookie: state } })));
    expect(new URL(bad.headers.get('location')!).searchParams.get('login')).toBe('error');

    const calls: string[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        calls.push(String(url));
        if (String(url).endsWith('/oauth2/token')) return Response.json({ access_token: 'discord-at' });
        if (String(url).endsWith('/users/@me')) return Response.json({ id: '111122223333444455', username: 'axiang', global_name: 'Axiang', avatar: 'abc' });
        return new Response('{}');
      }),
    );
    const ok = await callback(ctx(new Request(`${W}/api/farm/callback?state=s1&code=the-code`, { headers: { cookie: state } })));
    expect(new URL(ok.headers.get('location')!).pathname).toBe('/farm');
    expect(calls.some((u) => u.endsWith('/oauth2/token/revoke'))).toBe(true);
    const session = ok.headers.getSetCookie().find((c) => c.startsWith('pc_farm='))!;
    expect(session).not.toContain('111122223333444455');
    const cookie = session.split(';')[0]!;
    expect(await readSession(new Request(W, { headers: { cookie } }), env)).toEqual({ provider: 'discord', id: '111122223333444455', name: 'Axiang', avatar: 'abc' });
    expect(await (await me(ctx(new Request(`${W}/api/farm/me`, { headers: { cookie } })))).json()).toMatchObject({
      enabled: true,
      providers: { discord: true, google: false },
      user: { name: 'Axiang', provider: 'discord', avatarUrl: 'https://cdn.discordapp.com/avatars/111122223333444455/abc.png?size=64' },
    });
  });
});

describe('Google login', () => {
  const genv = { ...env, GOOGLE_CLIENT_SECRET: 'google-secret' } as Env;
  const idToken = (claims: Record<string, unknown>) =>
    `h.${btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(claims)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}.sig`;
  const good = {
    iss: 'https://accounts.google.com',
    aud: '1074602422748-1e8jcm5uigcn0svlsmnmvote34vgdmmt.apps.googleusercontent.com',
    exp: Math.floor(now / 1000) + 3600,
    email: 'Player@Gmail.com',
    email_verified: true,
    name: '翔',
    picture: 'https://lh3.googleusercontent.com/a/abc',
  };
  const state = `pc_farm_gstate=${encodeURIComponent('s9|/farm')}`;
  const run = async (claims: Record<string, unknown>) => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => (String(url).includes('/token') ? Response.json({ access_token: 'ya29', id_token: idToken(claims) }) : new Response('{}'))));
    return googleCallback(ctx(new Request(`${W}/api/farm/google/callback?state=s9&code=c`, { headers: { cookie: state } }), genv));
  };

  it('asks Google only for the email identity', async () => {
    const res = await googleLogin(ctx(new Request(`${W}/api/farm/google/login`), genv));
    const to = new URL(res.headers.get('location')!);
    expect(to.searchParams.get('scope')).toBe('openid email profile');
    expect(to.searchParams.get('redirect_uri')).toBe(`${W}/api/farm/google/callback`);
    expect(to.searchParams.has('access_type')).toBe(false);
  });

  it('accepts only a verified email for this client, and queries the farm by that email', async () => {
    expect(readIdToken(idToken(good))).toMatchObject({ email: 'Player@Gmail.com', name: '翔' });
    for (const bad of [{ ...good, email_verified: false }, { ...good, aud: 'someone-else' }, { ...good, exp: 1 }]) {
      expect(new URL((await run(bad)).headers.get('location')!).searchParams.get('login')).toBe('error');
    }
    const ok = await run(good);
    expect(new URL(ok.headers.get('location')!).searchParams.get('login')).toBe('connected');
    const cookie = ok.headers.getSetCookie().find((c) => c.startsWith('pc_farm='))!.split(';')[0]!;
    expect(cookie).not.toContain('gmail');
    expect(await readSession(new Request(W, { headers: { cookie } }), genv)).toMatchObject({ provider: 'google', email: 'player@gmail.com' });

    const fetchMock = vi.fn(async (_url: URL) => Response.json({ records: [], has_more: false }));
    vi.stubGlobal('fetch', fetchMock);
    await gacha(ctx(new Request(`${W}/api/farm/gacha?user_id=1&email=other@x.com`, { headers: { cookie } }), genv));
    const url = fetchMock.mock.calls[0]![0];
    expect(url.searchParams.get('email')).toBe('player@gmail.com');
    expect(url.searchParams.has('user_id')).toBe(false);
  });

  it('works without Discord configured, and keeps old Discord cookies valid', async () => {
    const onlyGoogle = { GOOGLE_CLIENT_SECRET: 'google-secret', DREAMSWORLD_API_KEY: 'dwf_test' } as Env;
    expect(await (await me(ctx(new Request(`${W}/api/farm/me`), onlyGoogle))).json()).toMatchObject({ enabled: true, providers: { discord: false, google: true } });
    const legacy = await seal('discord-secret', 'farm-discord-session', JSON.stringify({ id: '111122223333444455', name: 'Old', avatar: null }));
    expect(await readSession(new Request(W, { headers: { cookie: `pc_farm=${encodeURIComponent(legacy)}` } }), env)).toMatchObject({ provider: 'discord', id: '111122223333444455' });
  });
});

describe('/api/farm/gacha', () => {
  it('requires login and only ever queries the logged-in player', async () => {
    expect((await get()).status).toBe(401);
    expect((await get('', await sessionCookie(), { origin: 'https://evil.example' })).status).toBe(403);

    const fetchMock = vi.fn(async (_url: URL, _init?: RequestInit) => Response.json({ ok: true, records: [row(2), row(1)], has_more: false }));
    vi.stubGlobal('fetch', fetchMock);
    const res = await get('?user_id=999&email=a@b.c', await sessionCookie());
    const body = (await res.json()) as { status: string; records: { id: number }[] };
    expect(body.status).toBe('ok');
    expect(body.records.map((r) => r.id)).toEqual([2, 1]);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url.searchParams.get('user_id')).toBe('111122223333444455');
    expect(url.searchParams.has('email')).toBe(false);
    expect(new Headers(init!.headers).get('authorization')).toBe('Bearer dwf_test');
    expect(JSON.stringify(body)).not.toContain('dwf_');
  });

  it('caches 5 min, limits refresh to 30 s, then syncs incrementally', async () => {
    const cookie = await sessionCookie();
    const pages: Record<number, unknown> = { 1: { records: [row(3), row(2)], has_more: true }, 2: { records: [row(1)], has_more: false } };
    const fetchMock = vi.fn(async (url: URL) => Response.json(pages[Number(url.searchParams.get('page'))]));
    vi.stubGlobal('fetch', fetchMock);
    const t0 = now;

    await get('', cookie);
    expect(fetchMock).toHaveBeenCalledTimes(2); // first sync walks every page

    now = t0 + 60_000;
    const cached = (await (await get('?since=1', cookie)).json()) as { records: { id: number }[] };
    expect(cached.records.map((r) => r.id)).toEqual([3, 2]);
    expect(fetchMock).toHaveBeenCalledTimes(2); // automatic sync within 5 min is served from cache

    await get('?refresh=1', cookie);
    expect(fetchMock).toHaveBeenCalledTimes(3); // refresh after 30 s: one page, stops at the known id

    now = t0 + 70_000;
    const refused = (await (await get('?refresh=1', cookie)).json()) as { retryAfter?: number; records: unknown[] };
    expect(refused.retryAfter).toBe(20);
    expect(refused.records).toHaveLength(3);
    expect(fetchMock).toHaveBeenCalledTimes(3);

    pages[1] = { records: [row(4), row(3), row(2)], has_more: true };
    now = t0 + 7 * 60_000;
    const fresh = (await (await get('?since=3', cookie)).json()) as { records: { id: number }[] };
    expect(fresh.records.map((r) => r.id)).toEqual([4]);
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it('maps farm errors and keeps serving stored records', async () => {
    const cookie = await sessionCookie();
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{"ok":false}', { status: 404 })));
    expect(await (await get('', cookie)).json()).toMatchObject({ status: 'no-data', records: [] });

    const other = await sessionCookie('222233334444555566');
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ records: [row(1, 5)], has_more: false })));
    await get('', other);
    now += 10 * 60_000;
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 503 })));
    expect(await (await get('', other)).json()).toMatchObject({ status: 'maintenance', records: [{ id: 1 }] });

    const reject = vi.fn(async () => new Response('{"ok":false}', { status: 401 }));
    vi.stubGlobal('fetch', reject);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(await (await get('', other)).json()).toMatchObject({ status: 'unavailable', records: [{ id: 1 }] });
    now += 60_000;
    await get('?refresh=1', other);
    expect(reject).toHaveBeenCalledTimes(1); // a rejected key is not retried for every player
  });

  it('waits and retries once on 429', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response('', { status: 429 }))
      .mockResolvedValueOnce(Response.json({ records: [row(1)], has_more: false }));
    vi.stubGlobal('fetch', fetchMock);
    const pending = get('', await sessionCookie());
    // Let the session decryption and the first (429) call finish before moving the clock.
    while (fetchMock.mock.calls.length === 0) await new Promise((r) => setImmediate(r));
    for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r));
    await vi.advanceTimersByTimeAsync(10_000);
    expect(await (await pending).json()).toMatchObject({ status: 'ok', records: [{ id: 1 }] });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    vi.useRealTimers();
  });

  it('stops when the shared rate limiter is exhausted', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const limited = { ...env, FARM_API_LIMITER: { limit: async () => ({ success: false }) } } as unknown as Env;
    const res = await gacha(ctx(new Request(`${W}/api/farm/gacha`, { headers: { cookie: await sessionCookie() } }), limited));
    expect(await res.json()).toMatchObject({ status: 'busy' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('"delete my data" drops the cached records and the session', async () => {
    const cookie = await sessionCookie();
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ records: [row(1)], has_more: false })));
    await get('', cookie);
    expect(cache.store.size).toBe(1);
    const res = await del(ctx(new Request(`${W}/api/farm/delete`, { method: 'POST', headers: { origin: W, cookie } })));
    expect(cache.store.size).toBe(0);
    expect(res.headers.getSetCookie()[0]).toMatch(/^pc_farm=; .*Max-Age=0/);
  });
});
