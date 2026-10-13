import type { PoolAnalysis } from '../core/pity';
import { pityPmf } from '../core/probability';
import { formatNumber, formatPercent, t } from '../i18n';

const BUCKET = 10;

/**
 * Distribution of the pulls each 5★ took, in 10-pull buckets, against the model's
 * expectation for the same number of 5★ (dashed tick). One series + one reference mark.
 */
export function PityHistogram({ pool }: { pool: PoolAnalysis }) {
  const { rule } = pool;
  const n = pool.fiveStars.length;
  if (n === 0) return null;
  const buckets = Math.ceil(rule.hardPity / BUCKET);
  const counts = new Array<number>(buckets).fill(0);
  for (const f of pool.fiveStars) counts[Math.min(buckets - 1, Math.floor((f.pity - 1) / BUCKET))]! += 1;
  const pmf = pityPmf(rule);
  const expected = new Array<number>(buckets).fill(0);
  pmf.forEach((p, i) => (expected[Math.min(buckets - 1, Math.floor(i / BUCKET))]! += p * n));
  const max = Math.ceil(Math.max(1, ...counts, ...expected));

  const W = 400;
  const H = 180;
  const padL = 26;
  const padB = 24;
  const plotH = H - padB - 8;
  const slot = (W - padL) / buckets;
  const barW = Math.max(6, slot - 8);
  const y = (v: number) => 8 + plotH - (v / max) * plotH;

  return (
    <figure class="card chart-card">
      <figcaption>
        <h3>{t('chart.histTitle', { pool: t(rule.nameKey) })}</h3>
        <span class="legend">
          <span class="legend-swatch legend-bar" aria-hidden="true" />
          {t('chart.yours')}
          <span class="legend-swatch legend-tick" aria-hidden="true" />
          {t('chart.model')}
        </span>
      </figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={t('chart.histAria')} class="chart">
        {[0.5, 1].map((g) => (
          <line key={g} class="grid" x1={padL} x2={W} y1={y(max * g)} y2={y(max * g)} />
        ))}
        <text class="axis-label" x={padL - 6} y={y(max) + 4} text-anchor="end">
          {formatNumber(max)}
        </text>
        <text class="axis-label" x={padL - 6} y={y(0) + 4} text-anchor="end">
          0
        </text>
        {counts.map((c, i) => {
          const x = padL + i * slot + (slot - barW) / 2;
          const top = y(c);
          const h = Math.max(0, y(0) - top);
          const from = i * BUCKET + 1;
          const to = Math.min(rule.hardPity, (i + 1) * BUCKET);
          const tip = t('chart.histTip', {
            from,
            to,
            n: c,
            share: formatPercent(c / n, 0),
            exp: formatNumber(expected[i]!, 1),
          });
          return (
            <g key={i} class="hist-group">
              <title>{tip}</title>
              <rect class="hit" x={padL + i * slot} y={8} width={slot} height={plotH} />
              {c > 0 && <path class="bar-mark-data" d={roundedTop(x, top, barW, h, 4)} />}
              <line class="model-tick" x1={x - 2} x2={x + barW + 2} y1={y(expected[i]!)} y2={y(expected[i]!)} />
              <text class="axis-label" x={x + barW / 2} y={H - 8} text-anchor="middle">
                {to}
              </text>
            </g>
          );
        })}
        <line class="baseline" x1={padL} x2={W} y1={y(0)} y2={y(0)} />
      </svg>
    </figure>
  );
}

/** Bar path with rounded data-end, square at the baseline. */
function roundedTop(x: number, y: number, w: number, h: number, r: number): string {
  const rr = Math.min(r, w / 2, h);
  return `M${x},${y + h}V${y + rr}Q${x},${y} ${x + rr},${y}H${x + w - rr}Q${x + w},${y} ${x + w},${y + rr}V${y + h}Z`;
}
