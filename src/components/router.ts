import { useEffect, useState } from 'preact/hooks';

export type Route = 'dashboard' | 'import' | 'guide' | 'settings' | 'about';
const ROUTES: Route[] = ['dashboard', 'import', 'guide', 'settings', 'about'];

function parse(): Route {
  const r = location.hash.replace(/^#\/?/, '').split(/[?/]/)[0] as Route;
  return ROUTES.includes(r) ? r : 'dashboard';
}

export function useRoute(): Route {
  const [route, setRoute] = useState(parse);
  useEffect(() => {
    const on = () => {
      setRoute(parse());
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return route;
}

export function href(route: Route): string {
  return route === 'dashboard' ? '#/' : `#/${route}`;
}

export function navigate(route: Route): void {
  location.hash = href(route);
}
