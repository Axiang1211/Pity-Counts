import { error, type Env } from '../../_lib/env';
import { discordEnabled, farmCookie, farmEnabled, farmRedirectUri, STATE_COOKIE } from '../../_lib/farm';
import { randomState, safeReturn } from '../../_lib/seal';

/** GET /api/farm/login → Discord consent screen (scope "identify" only). */
export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  if (!farmEnabled(env) || !discordEnabled(env)) return error(503, 'farm-disabled');
  const back = safeReturn(new URL(request.url).searchParams.get('return'), '/farm');
  const state = randomState();
  const auth = new URL('https://discord.com/oauth2/authorize');
  auth.search = new URLSearchParams({
    client_id: env.DISCORD_CLIENT_ID!,
    redirect_uri: farmRedirectUri(request),
    response_type: 'code',
    scope: 'identify',
    state,
  }).toString();
  return new Response(null, {
    status: 302,
    headers: { location: auth.toString(), 'set-cookie': farmCookie(STATE_COOKIE, `${state}|${back}`, 600), 'cache-control': 'no-store' },
  });
};
