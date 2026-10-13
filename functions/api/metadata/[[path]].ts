import { error, type Env } from '../../_lib/env';

/**
 * Hot-updatable metadata. Files are read from the METADATA KV namespace (uploaded with
 * `npm run metadata:publish`, no redeploy needed) and fall back to the static copy bundled
 * under /metadata/ when KV is empty or not bound.
 */
const FILE = /^[a-z0-9_-]+\.json$/;

export const onRequestGet: PagesFunction<Env> = async ({ request, env, params }) => {
  const parts = Array.isArray(params.path) ? params.path : [params.path];
  const file = parts.join('/');
  if (!FILE.test(file)) return error(404, 'not-found');

  const versioned = new URL(request.url).searchParams.has('v');
  const cacheControl =
    file === 'manifest.json'
      ? 'public, max-age=300, stale-while-revalidate=3600'
      : versioned
        ? 'public, max-age=31536000, immutable'
        : 'public, max-age=3600';

  const fromKv = env.METADATA ? await env.METADATA.get(file, 'stream') : null;
  if (fromKv) {
    return new Response(fromKv, {
      headers: {
        'content-type': 'application/json; charset=utf-8',
        'cache-control': cacheControl,
        'x-metadata-source': 'kv',
      },
    });
  }

  const asset = await env.ASSETS.fetch(new URL(`/metadata/${file}`, request.url));
  if (!asset.ok) return error(404, 'not-found');
  const headers = new Headers(asset.headers);
  headers.set('cache-control', cacheControl);
  headers.set('x-metadata-source', 'static');
  return new Response(asset.body, { status: 200, headers });
};
