import { t, useLocale } from '../i18n';

export function AboutPage() {
  useLocale();
  return (
    <div class="page prose">
      <h1>{t('about.title')}</h1>
      <p>{t('about.intro')}</p>

      <h2>{t('about.privacyTitle')}</h2>
      <ul>
        <li>{t('about.privacy.1')}</li>
        <li>{t('about.privacy.2')}</li>
        <li>{t('about.privacy.3')}</li>
        <li>{t('about.privacy.4')}</li>
      </ul>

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
    </div>
  );
}
