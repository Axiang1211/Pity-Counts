import { useEffect, useState } from 'preact/hooks';

/**
 * Path-based routes (/privacy, /import, …). The Worker serves index.html for any path, so these
 * are real, shareable URLs. Old hash links (/#/about, /#/guide) are upgraded on load.
 */
export type Route = 'dashboard' | 'import' | 'guide' | 'settings' | 'about' | 'privacy' | 'terms' | 'history' | 'farm';

const PATHS: Record<Route, string> = {
  dashboard: '/',
  import: '/import',
  guide: '/guide',
  settings: '/settings',
  about: '/about',
  privacy: '/privacy',
  terms: '/terms',
  history: '/history',
  farm: '/farm',
};

/** Alternative spellings that still resolve. */
const ALIASES: Record<string, Route> = { 'privacy-policy': 'privacy', tos: 'terms' };

const NAV_EVENT = 'pc:navigate';

function resolve(segment: string): Route | undefined {
  const s = segment.replace(/^\/+|\/+$/g, '').toLowerCase();
  if (s === '') return 'dashboard';
  if (/^history\/\d{1,4}$/.test(s)) return 'history';
  if (s in ALIASES) return ALIASES[s];
  return (Object.keys(PATHS) as Route[]).find((r) => r !== 'dashboard' && PATHS[r] === `/${s}`);
}

export function routeForPath(pathname: string): Route | undefined {
  return resolve(pathname);
}

function current(): Route {
  return resolve(location.pathname) ?? 'dashboard';
}

/** Pool id of /history/:poolId. */
export function historyPool(): string | undefined {
  return /^\/history\/(\d{1,4})\/?$/.exec(location.pathname)?.[1];
}

export function historyHref(poolId: string): string {
  return `/history/${poolId}`;
}

/** Rewrite legacy (#/guide) and alias (/tos) URLs to the canonical path without reloading. */
export function normaliseLocation(): void {
  const legacy = /^#\/([\w-]*)/.exec(location.hash);
  if (legacy) {
    history.replaceState(null, '', PATHS[resolve(legacy[1]!) ?? 'dashboard']);
    return;
  }
  const route = resolve(location.pathname) ?? 'dashboard';
  if (route === 'history') return;
  if (PATHS[route] !== location.pathname) history.replaceState(null, '', PATHS[route] + location.search);
}

export function href(route: Route): string {
  return PATHS[route];
}

export function navigate(route: Route, path = PATHS[route]): void {
  if (location.pathname !== path) history.pushState(null, '', path);
  window.dispatchEvent(new Event(NAV_EVENT));
}

/** Turn same-origin clicks on route links into client-side navigation. */
function onClick(e: MouseEvent): void {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  const a = (e.target as Element | null)?.closest?.('a');
  if (!a || a.target || a.hasAttribute('download') || a.origin !== location.origin) return;
  const route = routeForPath(a.pathname);
  if (!route) return;
  e.preventDefault();
  navigate(route, a.pathname);
}

export function useRoute(): Route {
  // Track the path too, so moving between two /history/:poolId pages re-renders.
  const [state, setState] = useState(() => {
    normaliseLocation();
    return { route: current(), path: location.pathname };
  });
  useEffect(() => {
    const update = () => {
      setState({ route: current(), path: location.pathname });
      window.scrollTo(0, 0);
    };
    window.addEventListener(NAV_EVENT, update);
    window.addEventListener('popstate', update);
    document.addEventListener('click', onClick);
    return () => {
      window.removeEventListener(NAV_EVENT, update);
      window.removeEventListener('popstate', update);
      document.removeEventListener('click', onClick);
    };
  }, []);
  return state.route;
}
