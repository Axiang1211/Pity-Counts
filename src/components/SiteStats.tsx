import type { PoolAnalysis } from '../core/pity';
import type { GlobalStats } from '../core/stats';
import { formatNumber, formatPercent, t } from '../i18n';

export function SiteStats({ stats, pools }: { stats: GlobalStats; pools: PoolAnalysis[] }) {
  const rows = pools
    .map((p) => ({ p, s: stats.pools[p.rule.id] }))
    .filter((x): x is { p: PoolAnalysis; s: NonNullable<typeof x.s> } => !!x.s && x.s.fiveStars > 0);
  if (!rows.length) return null;
  return (
    <section class="card" aria-labelledby="site-title">
      <h2 id="site-title" class="card-title">{t('site.title')}</h2>
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th scope="col">{t('site.pool')}</th>
              <th scope="col">{t('site.players')}</th>
              <th scope="col">{t('site.rate')}</th>
              <th scope="col">{t('site.avg')}</th>
              <th scope="col">{t('site.you')}</th>
              <th scope="col">{t('site.win')}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ p, s }) => {
              const avg = s.pityHist.reduce((sum, c, i) => sum + c * (i + 1), 0) / s.fiveStars;
              const trials = s.wins + s.losses;
              return (
                <tr key={p.rule.id}>
                  <th scope="row">{t(p.rule.nameKey)}</th>
                  <td>{formatNumber(s.contributors)}</td>
                  <td>{formatPercent(s.fiveStars / s.pulls, 2)}</td>
                  <td>{formatNumber(avg, 1)}</td>
                  <td>{p.avgPity === null ? '—' : formatNumber(p.avgPity, 1)}</td>
                  <td>{trials ? formatPercent(s.wins / trials, 1) : '—'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p class="muted small">{t('site.note', { date: stats.updatedAt.slice(0, 16).replace('T', ' ') })}</p>
    </section>
  );
}
