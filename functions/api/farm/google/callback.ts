import { type Env } from '../../../_lib/env';
import { farmCookie, farmEnabled, googleEnabled, sealSession, SESSION_COOKIE, SESSION_MAX_AGE } from '../../../_lib/farm';
import { readCookie, safeReturn } from '../../../_lib/seal';
import { GOOGLE_CLIENT_ID } from '../../../_lib/site';
import { GOOGLE_STATE_COOKIE, googleRedirectUri } from './login';

interface IdClaims {
  iss?: string;
  aud?: string;
  exp?: number;
  email?: string;
  email_verified?: boolean | string;
  name?: string;
  picture?: string;
}

/** The ID token comes straight from Google's token endpoint over TLS, so its claims can be read directly. */
export function readIdToken(idToken: string): IdClaims | undefined {
  const part = idToken.split('.')[1];
  if (!part) return undefined;
  try {
    const bin = atob(part.replace(/-/g, '+').replace(/_/g, '/'));
    return JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)))) as IdClaims;
  } catch {
    return undefined;
  }
}

/**
 * Google redirects here. Only a Google-verified email address is accepted, so a player can only
 * ever look up the farm account registered with an inbox they control. The Google token is
 * revoked straight away; only the email (sealed in the session cookie) is kept.
 */
export const onRequestGet: PagesFunction<Env> = async ({ request, env, waitUntil }) => {
  const url = new URL(request.url);
  const [state, back] = (readCookie(request, GOOGLE_STATE_COOKIE) ?? '').split('|');
  const target = new URL(safeReturn(back, '/farm'), url.origin);
  const finish = (result: string, session?: string) => {
    target.searchParams.set('login', result);
    const headers = new Headers({ location: target.toString(), 'cache-control': 'no-store' });
    headers.append('set-cookie', farmCookie(GOOGLE_STATE_COOKIE, '', 0));
    if (session) headers.append('set-cookie', farmCookie(SESSION_COOKIE, session, SESSION_MAX_AGE));
    return new Response(null, { status: 302, headers });
  };

  if (!farmEnabled(env) || !googleEnabled(env)) return finish('error');
  if (!state || url.searchParams.get('state') !== state) return finish('error');
  if (url.searchParams.get('error')) return finish('denied');
  const code = url.searchParams.get('code');
  if (!code) return finish('error');

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code,
      client_id: GOOGLE_CLIENT_ID,
      client_secret: env.GOOGLE_CLIENT_SECRET!,
      redirect_uri: googleRedirectUri(request),
      grant_type: 'authorization_code',
    }).toString(),
  }).catch(() => undefined);
  const tokens = (await res?.json().catch(() => undefined)) as { id_token?: string; access_token?: string } | undefined;
  if (tokens?.access_token) {
    waitUntil(fetch(`https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(tokens.access_token)}`, { method: 'POST' }).catch(() => undefined));
  }
  const claims = tokens?.id_token ? readIdToken(tokens.id_token) : undefined;
  const verified = claims?.email_verified === true || claims?.email_verified === 'true';
  const issOk = claims?.iss === 'https://accounts.google.com' || claims?.iss === 'accounts.google.com';
  if (!claims || !claims.email || !verified || !issOk || claims.aud !== GOOGLE_CLIENT_ID || (claims.exp ?? 0) * 1000 < Date.now()) {
    return finish('error');
  }
  const email = claims.email.toLowerCase();
  const session = await sealSession(env, {
    provider: 'google',
    id: `g:${email}`,
    email,
    name: claims.name || email,
    avatar: claims.picture ?? null,
  });
  return finish('connected', session);
};
