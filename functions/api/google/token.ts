import { error, json, originAllowed, type Env } from '../../_lib/env';
import { clearCookie, openToken, readCookie, refreshAccess, setCookie, TOKEN_COOKIE, TOKEN_MAX_AGE } from '../../_lib/google';

/** POST /api/google/token → a short-lived Drive access token from the sealed refresh token. */
export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  if (!originAllowed(request, env)) return error(403, 'origin-not-allowed');
  if (!env.GOOGLE_CLIENT_SECRET) return error(503, 'google-server-disabled');
  const sealed = readCookie(request, TOKEN_COOKIE);
  if (!sealed) return error(401, 'not-connected');
  const refreshToken = await openToken(env.GOOGLE_CLIENT_SECRET, sealed);
  if (!refreshToken) return json({ error: 'reconnect' }, { status: 401, headers: { 'set-cookie': clearCookie(TOKEN_COOKIE) } });

  const res = await refreshAccess(env.GOOGLE_CLIENT_SECRET, refreshToken);
  if (!res.access_token) {
    // invalid_grant = revoked by the user or expired: forget it so the UI offers to reconnect.
    const gone = res.error === 'invalid_grant';
    return json(
      { error: gone ? 'reconnect' : 'google-unavailable' },
      { status: gone ? 401 : 502, headers: gone ? { 'set-cookie': clearCookie(TOKEN_COOKIE) } : {} },
    );
  }
  // Sliding expiry: every visit pushes the cookie's lifetime forward again.
  return json(
    { access_token: res.access_token, expires_in: res.expires_in ?? 3600 },
    { headers: { 'set-cookie': setCookie(TOKEN_COOKIE, sealed, TOKEN_MAX_AGE) } },
  );
};
