import { useEffect, useState } from 'preact/hooks';
import { PROVIDERS } from '../core/providers';
import { LOCALES, setLocale, t, useLocale } from '../i18n';
import { setGame, useStore } from '../state/store';
import { href, type Route } from './router';

const NAV: Route[] = ['dashboard', 'import', 'guide', 'settings'];

export function Header({ route }: { route: Route }) {
  const locale = useLocale();
  const game = useStore((s) => s.game);
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <header class={`site-header ${scrolled ? 'is-scrolled' : ''}`}>
      <div class="floating-nav-island">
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
            const selected = game === p.id;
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
                onClick={() => p.enabled && p.id !== 'dcplay' && setGame(p.id)}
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
    </header>
  );
}
