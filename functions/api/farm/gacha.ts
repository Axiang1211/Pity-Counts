import { error, json, originAllowed, type Env } from '../../_lib/env';
import { farmEnabled, readSession, syncPlayer } from '../../_lib/farm';

/**
 * GET /api/farm/gacha?since=<max id the browser has>&refresh=1
 * Records of the logged-in player only — there is no parameter to ask for anyone else.
 */
export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  if (!farmEnabled(env)) return error(503, 'farm-disabled');
  if (!originAllowed(request, env)) return error(403, 'origin-not-allowed');
  const session = await readSession(request, env);
  if (!session) return error(401, 'login-required');
  const params = new URL(request.url).searchParams;
  const sinceRaw = params.get('since');
  const since = sinceRaw && /^\d{1,20}$/.test(sinceRaw) ? Number(sinceRaw) : null;
  const result = await syncPlayer(request, env, session.id, { since, refresh: params.get('refresh') === '1' });
  return json(result);
};
