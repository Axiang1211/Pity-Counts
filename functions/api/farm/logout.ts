import { error, json, originAllowed, type Env } from '../../_lib/env';
import { farmCookie, SESSION_COOKIE } from '../../_lib/farm';

/** POST /api/farm/logout → forget the Discord session on this browser. */
export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  if (!originAllowed(request, env)) return error(403, 'origin-not-allowed');
  return json({ ok: true }, { headers: { 'set-cookie': farmCookie(SESSION_COOKIE, '', 0) } });
};
