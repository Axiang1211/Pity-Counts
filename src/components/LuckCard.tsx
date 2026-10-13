import type { LuckResult } from '../core/probability';
import { formatNumber, formatPercent, t } from '../i18n';

export function LuckCard({ luck, sitePercentile }: { luck: LuckResult; sitePercentile: number | null }) {
  return (
    <section class="card luck-card" aria-labelledby="luck-title">
      <h2 id="luck-title" class="card-title">{t('luck.title')}</h2>
      <div class="luck-body">
        <div class={`tier tier-${luck.tier}`}>{luck.tier}</div>
        <div>
          <p class="luck-name">{t(`luck.tier.${luck.tier}`)}</p>
          <p>{t('luck.beat', { pct: formatPercent(luck.percentile, 0) })}</p>
          {luck.avgPity !== null && luck.expectedAvgPity !== null && (
            <p class="muted">
              {t('luck.avgVsModel', { avg: formatNumber(luck.avgPity, 1), exp: formatNumber(luck.expectedAvgPity, 1) })}
            </p>
          )}
          {luck.winPercentile !== null && (
            <p class="muted">{t('luck.winPct', { pct: formatPercent(luck.winPercentile, 0) })}</p>
          )}
          {sitePercentile !== null && <p>{t('luck.site', { pct: formatPercent(sitePercentile, 0) })}</p>}
          {luck.lowConfidence && <p class="muted small">{t('luck.lowConfidence')}</p>}
        </div>
      </div>
      <details class="small muted">
        <summary>{t('luck.howTitle')}</summary>
        <p>{t('luck.how')}</p>
      </details>
    </section>
  );
}
