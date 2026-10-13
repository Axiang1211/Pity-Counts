import { isAuthKeyExpired, staleness } from '../core/staleness';
import type { Account } from '../core/types';
import { t } from '../i18n';
import { href } from './router';

export function StalenessBanner({ account }: { account: Account }) {
  const s = staleness(account);
  const urlFresh = account.savedUrl && !isAuthKeyExpired(account.savedUrl.savedAt);
  if (s.level === 'fresh' || s.level === 'never') {
    return (
      <p class="staleness staleness-fresh">
        {s.days === null ? t('stale.never') : s.days === 0 ? t('stale.today') : t('stale.fresh', { days: s.days })}
        {urlFresh ? ` · ${t('stale.urlValid')}` : ''}
      </p>
    );
  }
  return (
    <div class={`staleness staleness-${s.level}`} role="alert">
      <strong>{t(s.level === 'danger' ? 'stale.dangerTitle' : 'stale.warnTitle', { days: s.days ?? 0 })}</strong>
      <span>{t('stale.body', { left: s.daysUntilLoss ?? 0 })}</span>
      <a class="button button-small" href={href('import')}>
        {t('stale.cta')}
      </a>
    </div>
  );
}
