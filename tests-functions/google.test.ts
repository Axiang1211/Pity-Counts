import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Env } from '../functions/_lib/env';
import { openToken, safeReturn, sealToken } from '../functions/_lib/google';
import { onRequestGet as callback } from '../functions/api/google/callback';
import { onRequestPost as disconnect } from '../functions/api/google/disconnect';
import { onRequestGet as login } from '../functions/api/google/login';
import { onRequestGet as status } from '../functions/api/google/status';
import { onRequestPost as token } from '../functions/api/google/token';

const W = 'https://www.pitycounts.app.dreamsworld.top';
const SECRET = 'test-client-secret';
const env = { GOOGLE_CLIENT_SECRET: SECRET } as Env;
const ctx = (request: Request, e: Partial<Env> = env) =>
  ({ request, env: e, params: {}, waitUntil: () => {}, next: async () => new Response(), data: {} }) as unknown as EventContext<Env, string, Record<string, unknown>>;
const cookiesOf = (res: Response) => res.headers.getSetCookie();

afterEach(() => vi.unstubAllGlobals());

describe('sealed refresh-token cookie', () => {
  it('round-trips only with the same secret', async () => {
    const sealed = await sealToken(SECRET, '1//refresh-token');
    expect(sealed).not.toContain('refresh');
    expect(await openToken(SECRET, sealed)).toBe('1//refresh-token');
    expect(await openToken('other-secret', sealed)).toBeUndefined();
    expect(await openToken(SECRET, 'garbage')).toBeUndefined();
  });

  it('only allows same-site return paths', () => {
    expect(safeReturn('/settings?drive=backup')).toBe('/settings?drive=backup');
    for (const bad of ['https://evil.example', '//evil.example', '/\\evil.example', null]) expect(safeReturn(bad)).toBe('/settings');
  });
});

describe('/api/google/*', () => {
  it('is disabled without the client secret', async () => {
    expect((await login(ctx(new Request(`${W}/api/google/login`), {}))).status).toBe(503);
    expect(await (await status(ctx(new Request(`${W}/api/google/status`), {}))).json()).toEqual({ enabled: false, connected: false });
  });

  it('login → Google with offline access and a state cookie', async () => {
    const res = await login(ctx(new Request(`${W}/api/google/login?return=%2Fsettings%3Fdrive%3Dbackup`)));
    expect(res.status).toBe(302);
    const to = new URL(res.headers.get('location')!);
    expect(to.host).toBe('accounts.google.com');
    expect(to.searchParams.get('access_type')).toBe('offline');
    expect(to.searchParams.get('redirect_uri')).toBe(`${W}/api/google/callback`);
    expect(to.searchParams.get('scope')).toBe('https://www.googleapis.com/auth/drive.appdata');
    const state = to.searchParams.get('state')!;
    expect(cookiesOf(res)[0]).toContain(`pc_google_state=${encodeURIComponent(`${state}|/settings?drive=backup`)}`);
    expect(cookiesOf(res)[0]).toMatch(/HttpOnly; Secure; SameSite=Lax/);
  });

  it('callback rejects a state mismatch and stores a sealed token on success', async () => {
    const stateCookie = `pc_google_state=${encodeURIComponent('abc|/settings?drive=backup')}`;
    const bad = await callback(ctx(new Request(`${W}/api/google/callback?state=zzz&code=c`, { headers: { cookie: stateCookie } })));
    expect(new URL(bad.headers.get('location')!).searchParams.get('google')).toBe('error');

    const fetchMock = vi.fn(async () => Response.json({ access_token: 'a', expires_in: 3599, refresh_token: '1//rt' }));
    vi.stubGlobal('fetch', fetchMock);
    const ok = await callback(ctx(new Request(`${W}/api/google/callback?state=abc&code=the-code`, { headers: { cookie: stateCookie } })));
    const back = new URL(ok.headers.get('location')!);
    expect(back.pathname + back.search).toBe('/settings?drive=backup&google=connected');
    const body = String((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body);
    expect(body).toContain('code=the-code');
    expect(body).toContain('client_secret=test-client-secret');
    const tokenCookie = cookiesOf(ok).find((c) => c.startsWith('pc_google='))!;
    expect(tokenCookie).toMatch(/Max-Age=34560000; HttpOnly; Secure/);
    expect(tokenCookie).not.toContain('1//rt');
  });

  it('token: refreshes, and forgets a revoked grant', async () => {
    const sealed = await sealToken(SECRET, '1//rt');
    const post = () =>
      new Request(`${W}/api/google/token`, { method: 'POST', headers: { origin: W, cookie: `pc_google=${encodeURIComponent(sealed)}` } });
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ access_token: 'ya29.short', expires_in: 3599 })));
    const res = await token(ctx(post()));
    expect(await res.json()).toEqual({ access_token: 'ya29.short', expires_in: 3599 });

    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ error: 'invalid_grant' }, { status: 400 })));
    const gone = await token(ctx(post()));
    expect(gone.status).toBe(401);
    expect(cookiesOf(gone)[0]).toMatch(/^pc_google=; .*Max-Age=0/);

    const noCookie = await token(ctx(new Request(`${W}/api/google/token`, { method: 'POST', headers: { origin: W } })));
    expect(noCookie.status).toBe(401);
    const foreign = await token(ctx(new Request(`${W}/api/google/token`, { method: 'POST', headers: { origin: 'https://evil.example' } })));
    expect(foreign.status).toBe(403);
  });

  it('disconnect revokes at Google and clears the cookie', async () => {
    const sealed = await sealToken(SECRET, '1//rt');
    const fetchMock = vi.fn(async () => new Response('{}'));
    vi.stubGlobal('fetch', fetchMock);
    const res = await disconnect(
      ctx(new Request(`${W}/api/google/disconnect`, { method: 'POST', headers: { origin: W, cookie: `pc_google=${encodeURIComponent(sealed)}` } })),
    );
    expect((fetchMock.mock.calls[0] as unknown as [string])[0]).toBe('https://oauth2.googleapis.com/revoke');
    expect(cookiesOf(res)[0]).toMatch(/Max-Age=0/);
  });
});
