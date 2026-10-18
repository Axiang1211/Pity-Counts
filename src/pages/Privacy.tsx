import { ContactSection } from '../components/ContactSection';
import { t, useLocale } from '../i18n';

const GOOGLE_POLICY = 'https://developers.google.com/terms/api-services-user-data-policy';
const GOOGLE_PERMISSIONS = 'https://myaccount.google.com/permissions';
export const PRIVACY_UPDATED = '2026-10-18';

const SECTIONS: { key: string; items: number }[] = [
  { key: 'collect', items: 3 },
  { key: 'authkey', items: 3 },
  { key: 'google', items: 5 },
  { key: 'farm', items: 6 },
  { key: 'stats', items: 3 },
  { key: 'storage', items: 3 },
  { key: 'delete', items: 3 },
];

export function PrivacyPage() {
  useLocale();
  return (
    <div class="page prose">
      <h1>{t('privacy.title')}</h1>
      <p class="muted small">{t('privacy.updated', { date: PRIVACY_UPDATED })}</p>
      <p>{t('privacy.intro')}</p>

      {SECTIONS.map(({ key, items }) => (
        <section key={key}>
          <h2>{t(`privacy.${key}.title`)}</h2>
          <ul>
            {Array.from({ length: items }, (_, i) => (
              <li key={i}>{t(`privacy.${key}.${i + 1}`)}</li>
            ))}
          </ul>
          {key === 'google' && (
            <p>
              {t('privacy.google.limitedUse')}{' '}
              <a href={GOOGLE_POLICY} target="_blank" rel="noopener">
                Google API Services User Data Policy
              </a>
              {t('privacy.google.revoke')}{' '}
              <a href={GOOGLE_PERMISSIONS} target="_blank" rel="noopener">
                myaccount.google.com/permissions
              </a>
            </p>
          )}
        </section>
      ))}

      <h2>{t('privacy.changes.title')}</h2>
      <p>{t('privacy.changes.body')}</p>
      <p>{t('privacy.contact')}</p>

      <ContactSection />
    </div>
  );
}
