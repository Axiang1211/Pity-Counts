import type { Env } from '../functions/_lib/env';
import { error } from '../functions/_lib/env';
import { onRequest as redirectMiddleware } from '../functions/_middleware';
import { onRequest as gachaLogOther, onRequestPost as gachaLogPost } from '../functions/api/gacha-log';
import { onRequestGet as farmCallback } from '../functions/api/farm/callback';
import { onRequestPost as farmDelete } from '../functions/api/farm/delete';
import { onRequestGet as farmGacha } from '../functions/api/farm/gacha';
import { onRequestGet as farmGoogleCallback } from '../functions/api/farm/google/callback';
import { onRequestGet as farmGoogleLogin } from '../functions/api/farm/google/login';
import { onRequestGet as farmLogin } from '../functions/api/farm/login';
import { onRequestPost as farmLogout } from '../functions/api/farm/logout';
import { onRequestGet as farmMe } from '../functions/api/farm/me';
import { onRequestGet as googleCallback } from '../functions/api/google/callback';
import { onRequestPost as googleDisconnect } from '../functions/api/google/disconnect';
import { onRequestGet as googleLogin } from '../functions/api/google/login';
import { onRequestGet as googleStatus } from '../functions/api/google/status';
import { onRequestPost as googleToken } from '../functions/api/google/token';
import { onRequestGet as metadataGet } from '../functions/api/metadata/[[path]]';
import { onRequestGet as statsGet, onRequestPost as statsPost } from '../functions/api/stats';

/**
 * Cloudflare Workers entry (Workers + static assets, deployed with `npx wrangler deploy`).
 * The request handlers live in functions/ in Pages Functions style; this file routes to them,
 * so the same code also deploys unchanged as a Cloudflare Pages project.
 *
 * Static files in dist/ are served by the assets layer directly; only the paths listed in
 * wrangler.jsonc `assets.run_worker_first` (pages + /api/*) reach this Worker.
 */
type Handler = PagesFunction<Env, string>;

function context(request: Request, env: Env, ctx: ExecutionContext, next: () => Promise<Response>, params: Record<string, string | string[]> = {}) {
  return {
    request,
    env,
    params,
    data: {},
    functionPath: new URL(request.url).pathname,
    waitUntil: (p: Promise<unknown>) => ctx.waitUntil(p),
    passThroughOnException: () => ctx.passThroughOnException(),
    next,
  } as unknown as EventContext<Env, string, Record<string, unknown>>;
}

function route(request: Request): { handler: Handler; params?: Record<string, string[]> } | Response | undefined {
  const { pathname } = new URL(request.url);
  if (!pathname.startsWith('/api/')) return undefined;
  if (pathname === '/api/gacha-log') return { handler: request.method === 'POST' ? gachaLogPost : gachaLogOther };
  if (pathname === '/api/stats') {
    if (request.method === 'GET' || request.method === 'HEAD') return { handler: statsGet };
    if (request.method === 'POST') return { handler: statsPost };
    return error(405, 'method-not-allowed');
  }
  const methods: Record<string, [string, Handler]> = {
    '/api/google/login': ['GET', googleLogin],
    '/api/google/callback': ['GET', googleCallback],
    '/api/google/status': ['GET', googleStatus],
    '/api/google/token': ['POST', googleToken],
    '/api/google/disconnect': ['POST', googleDisconnect],
    '/api/farm/login': ['GET', farmLogin],
    '/api/farm/callback': ['GET', farmCallback],
    '/api/farm/google/login': ['GET', farmGoogleLogin],
    '/api/farm/google/callback': ['GET', farmGoogleCallback],
    '/api/farm/me': ['GET', farmMe],
    '/api/farm/gacha': ['GET', farmGacha],
    '/api/farm/logout': ['POST', farmLogout],
    '/api/farm/delete': ['POST', farmDelete],
  };
  if (pathname in methods) {
    const [method, handler] = methods[pathname]!;
    return request.method === method ? { handler } : error(405, 'method-not-allowed');
  }
  if (pathname.startsWith('/api/metadata/')) {
    if (request.method !== 'GET' && request.method !== 'HEAD') return error(405, 'method-not-allowed');
    return { handler: metadataGet as Handler, params: { path: pathname.slice('/api/metadata/'.length).split('/') } };
  }
  return error(404, 'not-found');
}

/**
 * Pages must never be served from a stale cache: the HTML names the hashed bundles of one build,
 * and /version.json tells an open page whether a newer build is live (src/core/version-check.ts).
 */
export function freshness(pathname: string, res: Response): Response {
  const type = res.headers.get('content-type') ?? '';
  const policy = pathname === '/version.json' ? 'no-store' : type.startsWith('text/html') ? 'no-cache' : undefined;
  if (!policy) return res;
  const out = new Response(res.body, res);
  out.headers.set('cache-control', policy);
  return out;
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const dispatch = async (): Promise<Response> => {
      const match = route(request);
      if (!match) return freshness(new URL(request.url).pathname, await env.ASSETS.fetch(request));
      if (match instanceof Response) return match;
      return match.handler(context(request, env, ctx, () => env.ASSETS.fetch(request), match.params));
    };
    return redirectMiddleware(context(request, env, ctx, dispatch));
  },
} satisfies ExportedHandler<Env>;
