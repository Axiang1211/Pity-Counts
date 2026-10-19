import { type Env } from '../../_lib/env';
import { discordEnabled, farmCookie, farmEnabled, farmRedirectUri, sealSession, SESSION_COOKIE, SESSION_MAX_AGE, STATE_COOKIE } from '../../_lib/farm';
import { readCookie, safeReturn } from '../../_lib/seal';

const DISCORD_API = 'https://discord.com/api/v10';

/**
 * Discord redirects here. We read the player's own user id once, seal it into the session
 * cookie and immediately revoke the Discord token: nothing else from Discord is kept.
 */
export const onRequestGet: PagesFunction<Env> = async ({ request, env, waitUntil }) => {
  const url = new URL(request.url);
  const [state, back] = (readCookie(request, STATE_COOKIE) ?? '').split('|');
  const target = new URL(safeReturn(back, '/farm'), url.origin);
  const finish = (result: string, session?: string) => {
    target.searchParams.set('login', result);
    const headers = new Headers({ location: target.toString(), 'cache-control': 'no-store' });
    headers.append('set-cookie', farmCookie(STATE_COOKIE, '', 0));
    if (session) headers.append('set-cookie', farmCookie(SESSION_COOKIE, session, SESSION_MAX_AGE));
    return new Response(null, { status: 302, headers });
  };

  if (!farmEnabled(env) || !discordEnabled(env)) return finish('error');
  if (!state || url.searchParams.get('state') !== state) return finish('error');
  if (url.searchParams.get('error')) return finish('denied');
  const code = url.searchParams.get('code');
  if (!code) return finish('error');

  const creds = { client_id: env.DISCORD_CLIENT_ID!, client_secret: env.DISCORD_CLIENT_SECRET! };
  const tokenRes = await fetch(`${DISCORD_API}/oauth2/token`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ ...creds, grant_type: 'authorization_code', code, redirect_uri: farmRedirectUri(request) }).toString(),
  }).catch(() => undefined);
  const token = (await tokenRes?.json().catch(() => undefined)) as { access_token?: string } | undefined;
  if (!token?.access_token) return finish('error');

  const meRes = await fetch(`${DISCORD_API}/users/@me`, { headers: { authorization: `Bearer ${token.access_token}` } }).catch(() => undefined);
  const me = (await meRes?.json().catch(() => undefined)) as { id?: string; username?: string; global_name?: string | null; avatar?: string | null } | undefined;
  waitUntil(
    fetch(`${DISCORD_API}/oauth2/token/revoke`, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ ...creds, token: token.access_token, token_type_hint: 'access_token' }).toString(),
    }).catch(() => undefined),
  );
  if (!me?.id || !/^\d{5,25}$/.test(me.id)) return finish('error');

  const session = await sealSession(env, { provider: 'discord', id: me.id, name: me.global_name || me.username || '', avatar: me.avatar ?? null });
  return finish('connected', session);
};
