import { useEffect } from 'preact/hooks';
import { Footer } from './components/Footer';
import { Header } from './components/Header';
import { ImportPreview } from './components/ImportPreview';
import { useRoute } from './components/router';
import { Toasts } from './components/Toasts';
import { t, useLocale } from './i18n';
import { AboutPage } from './pages/About';
import { PrivacyPage } from './pages/Privacy';
import { TermsPage } from './pages/Terms';
import { Dashboard } from './pages/Dashboard';
import { FarmPage } from './pages/Farm';
import { GuidePage } from './pages/Guide';
import { HistoryPage } from './pages/History';
import { ImportPage } from './pages/Import';
import { SettingsPage } from './pages/Settings';
import { useStore } from './state/store';

export function App() {
  const route = useRoute();
  const locale = useLocale();
  const game = useStore((s) => s.game);

  useEffect(() => {
    // Dreamsworld 農場 has its own page and theme; everything else follows the selected game.
    document.documentElement.dataset.game = route === 'farm' ? 'dcplay' : game;
  }, [game, route]);

  useEffect(() => {
    document.documentElement.lang = locale;
    document.title = `${t('app.name')} — ${t('app.tagline')}`;
  }, [locale]);

  return (
    <>
      <a class="skip-link" href="#main">
        {t('nav.skip')}
      </a>
      <Header route={route} />
      <main id="main" class="container">
        {route === 'dashboard' && <Dashboard />}
        {route === 'import' && <ImportPage />}
        {route === 'guide' && <GuidePage />}
        {route === 'settings' && <SettingsPage />}
        {route === 'about' && <AboutPage />}
        {route === 'privacy' && <PrivacyPage />}
        {route === 'terms' && <TermsPage />}
        {route === 'history' && <HistoryPage key={location.pathname} />}
        {route === 'farm' && <FarmPage />}
      </main>
      <Footer route={route} />
      <ImportPreview />
      <Toasts />
    </>
  );
}
