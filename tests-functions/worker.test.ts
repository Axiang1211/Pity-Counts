import { describe, expect, it } from 'vitest';
import type { Env } from '../functions/_lib/env';
import worker, { freshness } from '../worker/index';

const assets = {
  fetch: async (input: Request | URL | string) => {
    const href = input instanceof Request ? input.url : String(input);
    return new Response(`asset:${new URL(href).pathname}`);
  },
} as unknown as Fetcher;
const env = { ASSETS: assets } as Env;
const ctx = { waitUntil: () => {}, passThroughOnException: () => {} } as unknown as ExecutionContext;
const call = (url: string, init?: RequestInit) => worker.fetch(new Request(url, init), env, ctx);

describe('worker entry', () => {
  it('redirects the bare host before anything else', async () => {
    const res = await call('https://pitycounts.app.dreamsworld.top/api/stats?game=hk4e');
    expect(res.status).toBe(301);
    expect(res.headers.get('location')).toBe('https://www.pitycounts.app.dreamsworld.top/api/stats?game=hk4e');
  });

  it('routes /api/* to handlers and everything else to assets', async () => {
    const www = 'https://www.pitycounts.app.dreamsworld.top';
    expect(await (await call(`${www}/import`)).text()).toBe('asset:/import');
    expect(await (await call(`${www}/api/stats?game=hk4e`)).json()).toMatchObject({ disabled: true });
    expect((await call(`${www}/api/stats`, { method: 'DELETE' })).status).toBe(405);
    expect((await call(`${www}/api/gacha-log`)).status).toBe(405);
    expect((await call(`${www}/api/unknown`)).status).toBe(404);
    expect(await (await call(`${www}/api/metadata/hk4e.json`)).text()).toBe('asset:/metadata/hk4e.json');
    expect((await call(`${www}/api/metadata/../secret`)).status).toBe(404);
    expect(await (await call(`${www}/api/google/status`)).json()).toEqual({ enabled: false, connected: false });
    expect((await call(`${www}/api/google/token`)).status).toBe(405);
    expect((await call(`${www}/api/google/login`)).status).toBe(503);
  });

  it('keeps pages and version.json out of caches, and leaves other assets alone', () => {
    const html = new Response('<!doctype html>', { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'public, max-age=3600' } });
    expect(freshness('/import', html).headers.get('cache-control')).toBe('no-cache');
    const version = new Response('{"version":"x"}', { headers: { 'content-type': 'application/json' } });
    expect(freshness('/version.json', version).headers.get('cache-control')).toBe('no-store');
    const icon = new Response('x', { headers: { 'content-type': 'image/x-icon', 'cache-control': 'public, max-age=86400' } });
    expect(freshness('/favicon.ico', icon).headers.get('cache-control')).toBe('public, max-age=86400');
  });
});
