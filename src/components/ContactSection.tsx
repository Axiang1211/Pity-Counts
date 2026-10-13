import { config } from '../config';
import { t } from '../i18n';

/** Shared contact block for /about, /privacy and /terms. */
export function ContactSection() {
  return (
    <section>
      <h2>{t('contact.title')}</h2>
      <p>
        {t('contact.body')} <a href={`mailto:${config.contactEmail}`}>{config.contactEmail}</a>
      </p>
    </section>
  );
}
