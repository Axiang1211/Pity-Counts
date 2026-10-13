import { href } from '../components/router';
import { ContactSection } from '../components/ContactSection';
import { t, useLocale } from '../i18n';

export const TERMS_UPDATED = '2026-10-13';

const SECTIONS: { key: string; items: number }[] = [
  { key: 'service', items: 3 },
  { key: 'user', items: 4 },
  { key: 'thirdParty', items: 3 },
  { key: 'ip', items: 3 },
  { key: 'liability', items: 4 },
  { key: 'changes', items: 2 },
];

export function TermsPage() {
  useLocale();
  return (
    <div class="page prose">
      <h1>{t('terms.title')}</h1>
      <p class="muted small">{t('terms.updated', { date: TERMS_UPDATED })}</p>
      <p>
        {t('terms.intro')} <a href={href('privacy')}>{t('nav.privacy')}</a>
      </p>
      {SECTIONS.map(({ key, items }) => (
        <section key={key}>
          <h2>{t(`terms.${key}.title`)}</h2>
          <ul>
            {Array.from({ length: items }, (_, i) => (
              <li key={i}>{t(`terms.${key}.${i + 1}`)}</li>
            ))}
          </ul>
        </section>
      ))}
      <ContactSection />
    </div>
  );
}
