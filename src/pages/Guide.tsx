import { href } from '../components/router';
import { t, useLocale } from '../i18n';

/** FAQ. Step-by-step import instructions live on the import page. */
export function GuidePage() {
  useLocale();
  return (
    <div class="page guide">
      <h1>{t('guide.title')}</h1>
      <p>{t('guide.intro')}</p>
      <p>
        <a class="button button-primary" href={href('import')}>
          {t('guide.toImport')}
        </a>
      </p>
      <section class="card">
        {[1, 2, 3, 4, 5].map((i) => (
          <details key={i} class="faq" open={i === 1}>
            <summary>{t(`guide.faq.q${i}`)}</summary>
            <p>{t(`guide.faq.a${i}`)}</p>
          </details>
        ))}
      </section>
    </div>
  );
}
