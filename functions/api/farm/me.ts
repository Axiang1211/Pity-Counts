import { json, type Env } from '../../_lib/env';
import { avatarUrl, discordEnabled, farmEnabled, googleEnabled, readSession } from '../../_lib/farm';

/** GET /api/farm/me → whether the integration is on, which logins exist, and who is logged in. */
export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  const providers = { discord: discordEnabled(env), google: googleEnabled(env) };
  if (!farmEnabled(env)) return json({ enabled: false, providers, user: null });
  const s = await readSession(request, env);
  return json({
    enabled: true,
    providers,
    user: s ? { id: s.id, provider: s.provider, name: s.name, avatarUrl: avatarUrl(s) } : null,
  });
};
