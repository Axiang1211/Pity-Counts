import { error, type Env } from '../../../_lib/env';
import { farmCookie, farmEnabled, googleEnabled } from '../../../_lib/farm';
import { randomState, safeReturn } from '../../../_lib/seal';
import { GOOGLE_CLIENT_ID } from '../../../_lib/site';

export const GOOGLE_STATE_COOKIE = 'pc_farm_gstate';

export function googleRedirectUri(request: Request): string {
  return `${new URL(request.url).origin}/api/farm/google/callback`;
}

/** GET /api/farm/google/login → Google sign-in asking only for the (verified) email address. */
export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  if (!farmEnabled(env) || !googleEnabled(env)) return error(503, 'farm-disabled');
  const back = safeReturn(new URL(request.url).searchParams.get('return'), '/farm');
  const state = randomState();
  const auth = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  auth.search = new URLSearchParams({
    client_id: GOOGLE_CLIENT_ID,
    redirect_uri: googleRedirectUri(request),
    response_type: 'code',
    scope: 'openid email profile',
    prompt: 'select_account',
    state,
  }).toString();
  return new Response(null, {
    status: 302,
    headers: { location: auth.toString(), 'set-cookie': farmCookie(GOOGLE_STATE_COOKIE, `${state}|${back}`, 600), 'cache-control': 'no-store' },
  });
};
