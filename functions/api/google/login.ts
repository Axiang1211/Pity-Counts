import { error, type Env } from '../../_lib/env';
import { redirectUri, safeReturn, setCookie, STATE_COOKIE } from '../../_lib/google';
import { GOOGLE_CLIENT_ID, GOOGLE_SCOPE } from '../../_lib/site';

/** GET /api/google/login?return=/settings → Google consent screen (offline access). */
export const onRequestGet: PagesFunction<Env> = async ({ request, env }) => {
  if (!env.GOOGLE_CLIENT_SECRET) return error(503, 'google-server-disabled');
  const back = safeReturn(new URL(request.url).searchParams.get('return'));
  const state = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
  const auth = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  auth.search = new URLSearchParams({
    client_id: GOOGLE_CLIENT_ID,
    redirect_uri: redirectUri(request),
    response_type: 'code',
    scope: GOOGLE_SCOPE,
    access_type: 'offline',
    // Always show consent so Google issues a fresh refresh token.
    prompt: 'consent',
    include_granted_scopes: 'true',
    state,
  }).toString();
  return new Response(null, {
    status: 302,
    headers: {
      location: auth.toString(),
      'set-cookie': setCookie(STATE_COOKIE, `${state}|${back}`, 600),
      'cache-control': 'no-store',
    },
  });
};
