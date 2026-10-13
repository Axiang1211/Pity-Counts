import { href } from '../components/router';
import { ContactSection } from '../components/ContactSection';
import { t, useLocale } from '../i18n';

const FEATURES = 6;

export function AboutPage() {
  useLocale();
  return (
    <div class="page prose">
      <img class="hero-logo" src="/brand/logo-256.webp" srcset="/brand/logo-512.webp 2x" width="160" height="160" alt="Pity Counts" />
      <h1>{t('about.title')}</h1>
      <p>{t('about.intro')}</p>

      <h2>{t('about.featuresTitle')}</h2>
      <ul>
        {Array.from({ length: FEATURES }, (_, i) => (
          <li key={i}>{t(`about.features.${i + 1}`)}</li>
        ))}
      </ul>

      <h2>{t('about.privacyTitle')}</h2>
      <p>
        {t('about.privacyBody')} <a href={href('privacy')}>{t('nav.privacy')}</a>
        {' · '}
        <a href={href('terms')}>{t('nav.terms')}</a>
      </p>

      <h2>{t('about.creditsTitle')}</h2>
      <ul>
        <li>
          <a href="https://uigf.org" target="_blank" rel="noopener">
            UIGF-org
          </a>{' '}
          — {t('about.credits.uigf')}
        </li>
        <li>
          <a href="https://github.com/lgou2w/HoYo.Gacha" target="_blank" rel="noopener">
            lgou2w/HoYo.Gacha
          </a>{' '}
          — {t('about.credits.hoyogacha')}
        </li>
      </ul>

      <h2>{t('about.disclaimerTitle')}</h2>
      <p>{t('about.disclaimer')}</p>
      <ContactSection />
    </div>
  );
}
