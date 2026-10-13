import type { Env } from './_lib/env';
import { BARE_HOST, CANONICAL_HOST } from './_lib/site';

/**
 * pitycounts.app.dreamsworld.top → https://www.pitycounts.app.dreamsworld.top (same path + query).
 * Other hosts (*.pages.dev previews, localhost) pass through untouched.
 */
export const onRequest: PagesFunction<Env> = async ({ request, next }) => {
  const url = new URL(request.url);
  if (url.hostname.toLowerCase() === BARE_HOST) {
    url.hostname = CANONICAL_HOST;
    url.protocol = 'https:';
    url.port = '';
    // 308 keeps the method and body for non-GET requests.
    const status = request.method === 'GET' || request.method === 'HEAD' ? 301 : 308;
    return new Response(null, { status, headers: { location: url.toString(), 'cache-control': 'public, max-age=86400' } });
  }
  return next();
};
