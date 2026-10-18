import { json, type Env } from '../../_lib/env';
import { farmEnabled, readSession } from '../../_lib/farm';

/** GET /api/farm/me → whether the integration is on, and who is logged in on this browser. */
export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  if (!farmEnabled(env)) return json({ enabled: false, user: null });
  const s = await readSession(request, env);
  return json({ enabled: true, user: s ? { id: s.id, name: s.name, avatar: s.avatar } : null });
};
