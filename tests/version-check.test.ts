import { describe, expect, it } from 'vitest';
import { decideReload, fetchLatestVersion } from '../src/core/version-check';

describe('new-version reload', () => {
  it('reloads once when the server has another build', () => {
    expect(decideReload('a1', 'b2', null)).toBe('reload');
    expect(decideReload('a1', 'b2', 'chunk')).toBe('reload');
    // Already reloaded for b2 in this tab and still running a1: a cache is in the way, stop.
    expect(decideReload('a1', 'b2', 'b2')).toBe('skip');
  });

  it('does nothing when up to date, offline or in dev', () => {
    expect(decideReload('a1', 'a1', null)).toBe('skip');
    expect(decideReload('a1', undefined, null)).toBe('skip');
    expect(decideReload('dev', 'b2', null)).toBe('skip');
  });

  it('reads /version.json without caching and survives failures', async () => {
    let seen: { url: string; init?: RequestInit } | undefined;
    const ok = (async (url: string, init?: RequestInit) => {
      seen = { url, init };
      return new Response(JSON.stringify({ version: 'b2' }));
    }) as unknown as typeof fetch;
    expect(await fetchLatestVersion(ok)).toBe('b2');
    expect(seen?.url).toMatch(/^\/version\.json\?t=\d+$/);
    expect(seen?.init?.cache).toBe('no-store');

    const down = (async () => new Response('nope', { status: 503 })) as unknown as typeof fetch;
    expect(await fetchLatestVersion(down)).toBeUndefined();
    const offline = (async () => {
      throw new TypeError('Failed to fetch');
    }) as unknown as typeof fetch;
    expect(await fetchLatestVersion(offline)).toBeUndefined();
  });
});
