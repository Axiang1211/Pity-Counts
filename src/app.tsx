import { useEffect } from 'preact/hooks';
import { Footer } from './components/Footer';
import { Header } from './components/Header';
import { useRoute } from './components/router';
import { Toasts } from './components/Toasts';
import { t, useLocale } from './i18n';
import { AboutPage } from './pages/About';
import { Dashboard } from './pages/Dashboard';
import { GuidePage } from './pages/Guide';
import { ImportPage } from './pages/Import';
import { SettingsPage } from './pages/Settings';
import { useStore } from './state/store';

export function App() {
  const route = useRoute();
  const locale = useLocale();
  const game = useStore((s) => s.game);

  useEffect(() => {
    document.documentElement.dataset.game = game;
  }, [game]);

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
      </main>
      <Footer />
      <Toasts />
    </>
  );
}
