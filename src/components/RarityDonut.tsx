import { formatNumber, formatPercent, t } from '../i18n';

const R = 52;
const STROKE = 20;
const C = 2 * Math.PI * R;
/** Gap between segments (in px along the ring) so neighbouring colours never touch. */
const GAP = 2;

/** Share of pulls per rarity, with every value labelled directly next to the ring. */
export function RarityDonut({ counts }: { counts: { 5: number; 4: number; 3: number } }) {
  const total = counts[5] + counts[4] + counts[3];
  const slices = ([5, 4, 3] as const).map((rank) => ({ rank, n: counts[rank] })).filter((s) => s.n > 0);
  const gap = slices.length > 1 ? GAP : 0;
  let offset = 0;

  return (
    <figure class="card chart-card donut-card">
      <figcaption>
        <h3>{t('history.rarityTitle')}</h3>
      </figcaption>
      <div class="donut">
        <svg viewBox="0 0 140 140" width="140" height="140" role="img" aria-label={t('history.rarityAria')}>
          <g transform="rotate(-90 70 70)">
            <circle cx="70" cy="70" r={R} fill="none" stroke="var(--surface-2)" stroke-width={STROKE} />
            {slices.map((s) => {
              const len = (s.n / total) * C;
              const el = (
                <circle
                  key={s.rank}
                  cx="70"
                  cy="70"
                  r={R}
                  fill="none"
                  stroke={`var(--r${s.rank})`}
                  stroke-width={STROKE}
                  stroke-dasharray={`${Math.max(0.5, len - gap)} ${C}`}
                  stroke-dashoffset={-offset}
                />
              );
              offset += len;
              return el;
            })}
          </g>
          <text x="70" y="66" text-anchor="middle" class="donut-total">
            {formatNumber(total)}
          </text>
          <text x="70" y="84" text-anchor="middle" class="donut-caption">
            {t('history.pulls')}
          </text>
        </svg>
        <ul class="donut-legend">
          {([5, 4, 3] as const).map((rank) => (
            <li key={rank}>
              <span class={`swatch r${rank}`} aria-hidden="true" />
              <span>{rank}★</span>
              <b>{formatNumber(counts[rank])}</b>
              <span class="muted">{total ? formatPercent(counts[rank] / total, 2) : '—'}</span>
            </li>
          ))}
        </ul>
      </div>
    </figure>
  );
}
