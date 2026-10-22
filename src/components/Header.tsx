import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { PROVIDERS } from '../core/providers';
import { LOCALES, setLocale, t, useLocale } from '../i18n';
import { setGame, useStore } from '../state/store';
import { href, navigate, type Route } from './router';
import { createHeaderScrollTracker } from './headerScroll';

const NAV: Route[] = ['dashboard', 'guide', 'settings'];

export function Header({ route }: { route: Route }) {
  const locale = useLocale();
  const game = useStore((s) => s.game);
  const currentGame = route === 'farm' ? 'dcplay' : game;
  const [scrolled, setScrolled] = useState(false);
  const islandRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const title = titleRef.current;
    const island = islandRef.current;
    if (!title || !island) return;
    const measure = () => island.style.setProperty('--header-capsule-width', `${title.offsetWidth}px`);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(title);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const track = createHeaderScrollTracker();
    const onScroll = () => setScrolled(track(window.scrollY, document.documentElement.scrollHeight - window.innerHeight));
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <header class={`site-header ${scrolled ? 'is-scrolled' : ''}`}>
      <div class="floating-nav-island" ref={islandRef}>
        <div class="header-current-game" ref={titleRef} aria-hidden={!scrolled}>
          {t(`game.${currentGame}`)}
        </div>
        <div class="header-expanded" inert={scrolled} aria-hidden={scrolled}>
          <div class="header-row">
            <a class="brand" href={href('dashboard')}>
              <img class="brand-mark" src="/brand/mark-128.webp" width="34" height="34" alt="" />
              <span>{t('app.name')}</span>
            </a>
            <nav class="main-nav" aria-label={t('nav.label')}>
              {NAV.map((r) => (
                <a key={r} href={href(r)} aria-current={route === r ? 'page' : undefined}>
                  {t(`nav.${r}`)}
                </a>
              ))}
            </nav>
            <label class="locale-picker">
              <span class="sr-only">{t('settings.language')}</span>
              <select value={locale} onChange={(e) => setLocale((e.target as HTMLSelectElement).value as typeof locale)}>
                {LOCALES.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.label}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div class="game-tabs" role="tablist" aria-label={t('nav.games')}>
            {PROVIDERS.map((p) => {
              // Dreamsworld 農場 is its own page (/farm); the HoYoverse titles share the dashboard.
              const isFarm = p.id === 'dcplay';
              const selected = isFarm ? route === 'farm' : route !== 'farm' && game === p.id;
              const choose = () => {
                if (!p.enabled) return;
                if (isFarm) return navigate('farm');
                setGame(p.id as Exclude<typeof p.id, 'dcplay'>);
                if (route === 'farm') navigate('dashboard');
              };
              return (
                <button
                  key={p.id}
                  type="button"
                  role="tab"
                  class={`game-tab filter-chip ${selected ? 'is-selected' : ''}`}
                  data-game={p.id}
                  aria-selected={selected}
                  disabled={!p.enabled}
                  title={p.enabled ? undefined : t('game.comingSoon')}
                  onClick={choose}
                >
                  <span class="check-icon" aria-hidden="true">
                    ✓
                  </span>
                  <span>{t(p.nameKey)}</span>
                  {!p.enabled && <span class="badge-soon">{t('game.soon')}</span>}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </header>
  );
}
