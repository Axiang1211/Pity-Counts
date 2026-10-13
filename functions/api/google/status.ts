import { json, type Env } from '../../_lib/env';
import { readCookie, TOKEN_COOKIE } from '../../_lib/google';

/** GET /api/google/status → whether server-side connection is available and in use here. */
export const onRequestGet: PagesFunction<Env> = async ({ request, env }) =>
  json({ enabled: !!env.GOOGLE_CLIENT_SECRET, connected: !!env.GOOGLE_CLIENT_SECRET && !!readCookie(request, TOKEN_COOKIE) });
