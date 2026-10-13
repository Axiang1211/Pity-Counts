import { PROVIDERS } from '../core/providers';
import { LOCALES, setLocale, t, useLocale } from '../i18n';
import { setGame, useStore } from '../state/store';
import { href, type Route } from './router';

const NAV: Route[] = ['dashboard', 'import', 'guide', 'settings'];

export function Header({ route }: { route: Route }) {
  const locale = useLocale();
  const game = useStore((s) => s.game);
  return (
    <header class="site-header">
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
        {PROVIDERS.map((p) => (
          <button
            key={p.id}
            type="button"
            role="tab"
            class="game-tab"
            data-game={p.id}
            aria-selected={game === p.id}
            disabled={!p.enabled}
            title={p.enabled ? undefined : t('game.comingSoon')}
            onClick={() => p.enabled && p.id !== 'dcplay' && setGame(p.id)}
          >
            {t(p.nameKey)}
            {!p.enabled && <span class="badge-soon">{t('game.soon')}</span>}
          </button>
        ))}
      </div>
    </header>
  );
}
