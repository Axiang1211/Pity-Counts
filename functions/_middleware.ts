import type { Env } from './_lib/env';
import { BARE_HOST, CANONICAL_HOST } from './_lib/site';

/**
 * Canonical origin is https://www.pitycounts.app.dreamsworld.top:
 *   - pitycounts.app.dreamsworld.top (http or https) → https://www…
 *   - http://www…                                    → https://www…
 * Path and query are kept. Other hosts (*.workers.dev previews, localhost) pass through.
 */
export const onRequest: PagesFunction<Env> = async ({ request, next }) => {
  const url = new URL(request.url);
  const host = url.hostname.toLowerCase();
  const production = host === BARE_HOST || host === CANONICAL_HOST;
  if (production && (host !== CANONICAL_HOST || url.protocol !== 'https:')) {
    url.hostname = CANONICAL_HOST;
    url.protocol = 'https:';
    url.port = '';
    // 308 keeps the method and body for non-GET requests.
    const status = request.method === 'GET' || request.method === 'HEAD' ? 301 : 308;
    return new Response(null, { status, headers: { location: url.toString(), 'cache-control': 'public, max-age=86400' } });
  }
  return next();
};
