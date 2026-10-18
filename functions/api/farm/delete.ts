import { error, json, originAllowed, type Env } from '../../_lib/env';
import { deleteCache, farmCookie, readSession, SESSION_COOKIE } from '../../_lib/farm';

/**
 * POST /api/farm/delete → "刪除我的資料": drop this player's records from the edge cache and
 * end the session. The browser deletes its own copy at the same time.
 */
export const onRequestPost: PagesFunction<Env> = async ({ request, env }) => {
  if (!originAllowed(request, env)) return error(403, 'origin-not-allowed');
  const session = await readSession(request, env);
  if (session) await deleteCache(request, session.id);
  return json({ ok: true }, { headers: { 'set-cookie': farmCookie(SESSION_COOKIE, '', 0) } });
};
