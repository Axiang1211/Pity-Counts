import { type Env } from '../../_lib/env';
import {
  clearCookie,
  exchangeCode,
  readCookie,
  redirectUri,
  safeReturn,
  sealToken,
  setCookie,
  STATE_COOKIE,
  TOKEN_COOKIE,
  TOKEN_MAX_AGE,
} from '../../_lib/google';

/** Google redirects here after consent: store the sealed refresh token, go back to the app. */
export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const url = new URL(request.url);
  const [state, back] = (readCookie(request, STATE_COOKIE) ?? '').split('|');
  const target = new URL(safeReturn(back), url.origin);
  const finish = (result: string, tokenCookie?: string) => {
    target.searchParams.set('google', result);
    const headers = new Headers({ location: target.toString(), 'cache-control': 'no-store' });
    headers.append('set-cookie', clearCookie(STATE_COOKIE));
    if (tokenCookie) headers.append('set-cookie', tokenCookie);
    return new Response(null, { status: 302, headers });
  };

  if (!env.GOOGLE_CLIENT_SECRET) return finish('error');
  if (!state || url.searchParams.get('state') !== state) return finish('error');
  if (url.searchParams.get('error')) return finish('denied');
  const code = url.searchParams.get('code');
  if (!code) return finish('error');

  const tokens = await exchangeCode(env.GOOGLE_CLIENT_SECRET, code, redirectUri(request));
  if (!tokens.refresh_token) return finish('error');
  const sealed = await sealToken(env.GOOGLE_CLIENT_SECRET, tokens.refresh_token);
  return finish('connected', setCookie(TOKEN_COOKIE, sealed, TOKEN_MAX_AGE));
};
