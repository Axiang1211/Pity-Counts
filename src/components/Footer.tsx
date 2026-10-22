import { t } from '../i18n';
import { href, type Route } from './router';

export function Footer({ route }: { route: Route }) {
  return (
    <footer class="site-footer">
      {route !== 'farm' && <p class="disclaimer">{t('footer.disclaimer')}</p>}
      <p class="footer-links">
        <a href={href('about')}>{t('nav.about')}</a>
        <span aria-hidden="true">·</span>
        <a href={href('privacy')}>{t('nav.privacy')}</a>
        <span aria-hidden="true">·</span>
        <a href={href('terms')}>{t('nav.terms')}</a>
        <span aria-hidden="true">·</span>
        <a href={href('guide')}>{t('nav.guide')}</a>
      </p>
    </footer>
  );
}
