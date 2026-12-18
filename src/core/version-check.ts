/**
 * Reload into the newest deployed build.
 *
 * Every build writes its id into the bundle (`__APP_VERSION__`) and into /version.json, which is
 * served with `Cache-Control: no-store`. When the page opens (and when it comes back after being
 * hidden for a while, e.g. a phone tab or a home-screen app resumed the next day) it fetches
 * /version.json; if the server has a different build, the page reloads once so the browser picks
 * up the new HTML and scripts instead of a cached copy. A per-tab marker stops reload loops when a
 * cache somewhere still hands out the old page.
 */

const RELOADED_FOR = 'pc.reloadedFor';
/** A tab hidden at least this long is treated like a fresh open when it comes back. */
export const RESUME_AFTER_MS = 10 * 60 * 1000;

export type ReloadDecision = 'reload' | 'skip';

/** Pure decision, kept separate for tests. */
export function decideReload(current: string, latest: string | undefined, reloadedFor: string | null): ReloadDecision {
  if (!latest || current === 'dev' || latest === current) return 'skip';
  // Already reloaded once for this build in this tab and still got the old one: don't loop.
  if (reloadedFor === latest) return 'skip';
  return 'reload';
}

export async function fetchLatestVersion(fetchImpl: typeof fetch = fetch): Promise<string | undefined> {
  try {
    const res = await fetchImpl(`/version.json?t=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) return undefined;
    const body = (await res.json()) as { version?: unknown };
    return typeof body.version === 'string' ? body.version : undefined;
  } catch {
    return undefined; // offline or blocked: keep running what we have
  }
}

function session(): Storage | undefined {
  try {
    return window.sessionStorage;
  } catch {
    return undefined;
  }
}

let checking = false;

export async function checkForNewVersion(): Promise<void> {
  if (checking) return;
  checking = true;
  try {
    const latest = await fetchLatestVersion();
    const store = session();
    const reloadedFor = store?.getItem(RELOADED_FOR) ?? null;
    if (latest && latest === __APP_VERSION__) store?.removeItem(RELOADED_FOR);
    if (decideReload(__APP_VERSION__, latest, reloadedFor) === 'reload') {
      store?.setItem(RELOADED_FOR, latest!);
      window.location.reload();
    }
  } finally {
    checking = false;
  }
}

export function startVersionCheck(): void {
  if (typeof window === 'undefined' || __APP_VERSION__ === 'dev') return;
  void checkForNewVersion();

  let hiddenAt = 0;
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') hiddenAt = Date.now();
    else if (hiddenAt && Date.now() - hiddenAt >= RESUME_AFTER_MS) void checkForNewVersion();
  });
  // Restored from the back/forward cache: the old page is shown without loading anything.
  window.addEventListener('pageshow', (e) => {
    if (e.persisted) void checkForNewVersion();
  });
  // A lazily loaded chunk of the old build was removed by a new deploy: load the new build.
  window.addEventListener('vite:preloadError', (e) => {
    const store = session();
    if (store?.getItem(RELOADED_FOR) === 'chunk') return;
    e.preventDefault();
    store?.setItem(RELOADED_FOR, 'chunk');
    window.location.reload();
  });
}
