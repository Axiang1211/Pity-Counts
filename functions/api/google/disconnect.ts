import { error, json, originAllowed, type Env } from '../../_lib/env';
import { clearCookie, openToken, readCookie, revoke, TOKEN_COOKIE } from '../../_lib/google';

/** POST /api/google/disconnect → revoke at Google and delete the cookie. */
export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  if (!originAllowed(request, env)) return error(403, 'origin-not-allowed');
  const sealed = readCookie(request, TOKEN_COOKIE);
  if (sealed && env.GOOGLE_CLIENT_SECRET) {
    const refreshToken = await openToken(env.GOOGLE_CLIENT_SECRET, sealed);
    if (refreshToken) await revoke(refreshToken);
  }
  return json({ ok: true }, { headers: { 'set-cookie': clearCookie(TOKEN_COOKIE) } });
};
