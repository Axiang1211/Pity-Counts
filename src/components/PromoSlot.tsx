import { config } from '../config';
import { t } from '../i18n';

/**
 * Reserved placement for future cross-promotion (e.g. Dream's World merchandise for the
 * game being viewed). Renders nothing until VITE_PROMO_ENABLED=true, so the layout is ready
 * but nothing commercial ships by accident.
 */
export function PromoSlot({ placement, game }: { placement: 'dashboard' | 'sidebar'; game: string }) {
  if (!config.promo.enabled || !config.promo.url) return null;
  const url = new URL(config.promo.url);
  url.searchParams.set('utm_source', 'pity-counts');
  url.searchParams.set('utm_medium', placement);
  url.searchParams.set('utm_campaign', game);
  return (
    <aside class="promo-slot" data-placement={placement}>
      <span class="promo-label">{t('promo.label')}</span>
      <a href={url.toString()} target="_blank" rel="noopener sponsored">
        {t('promo.cta')}
      </a>
    </aside>
  );
}
