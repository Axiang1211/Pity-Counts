import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { monthlyPulls, niceMax, type MonthBucket } from '../core/monthly';
import type { GachaRecord } from '../core/types';
import { formatNumber, t } from '../i18n';

const STEP = 26;
const BAR = 18;
const PLOT_H = 190;
const TOP = 22;
const AXIS_H = 34;
/** Bars start here inside the scrolling plot; the y-axis sits in its own fixed column. */
const LEFT = 4;
const AXIS_W = 40;
/** 2px surface gap between stacked segments, so neighbours never touch. */
const GAP = 2;

/**
 * Pulls per month, stacked by rarity (3★ at the base, 5★ on top). One y-axis, recessive grid,
 * 4px rounded data-end, direct labels only on the peak and the latest month, hover tooltip,
 * and a table view for exact numbers.
 */
export function MonthlyChart({ records }: { records: GachaRecord[] }) {
  const months = useMemo(() => monthlyPulls(records), [records]);
  const scroller = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<{ b: MonthBucket; x: number } | null>(null);

  useEffect(() => {
    const el = scroller.current;
    if (el) el.scrollLeft = el.scrollWidth;
  }, [months.length]);

  if (months.length === 0) return null;
  const max = niceMax(Math.max(...months.map((m) => m.total)));
  const y = (v: number) => TOP + PLOT_H - (v / max) * PLOT_H;
  const width = LEFT + months.length * STEP + 8;
  const peak = months.reduce((a, b) => (b.total > a.total ? b : a));
  const latest = months.at(-1)!;
  const active = months.filter((m) => m.total > 0);
  // Near the right edge of the visible area, show the tooltip on the left of the bar.
  const sc = scroller.current;
  const flip = !!hover && !!sc && hover.x > sc.scrollLeft + sc.clientWidth - 150;
  const avg = active.length ? active.reduce((s, m) => s + m.total, 0) / active.length : 0;

  return (
    <figure class="card chart-card monthly-chart">
      <figcaption>
        <h3>{t('monthly.title')}</h3>
        <span class="chart-legend">
          {([5, 4, 3] as const).map((r) => (
            <span key={r}>
              <i class={`swatch r${r}`} aria-hidden="true" />
              {r}★
            </span>
          ))}
        </span>
      </figcaption>
      <p class="muted small monthly-summary">
        {t('monthly.summary', { avg: formatNumber(avg, 0), peak: peak.month, n: formatNumber(peak.total) })}
      </p>
      <div class="monthly-plot">
        <svg class="chart monthly-axis" width={AXIS_W} height={TOP + PLOT_H + AXIS_H} aria-hidden="true">
          {[0, 0.5, 1].map((g) => (
            <text key={g} class="axis-label" x={AXIS_W - 6} y={y(max * g) + 4} text-anchor="end">
              {formatNumber(max * g)}
            </text>
          ))}
        </svg>
        <div class="monthly-scroll" ref={scroller} onPointerLeave={() => setHover(null)}>
          <svg class="chart" width={width} height={TOP + PLOT_H + AXIS_H} viewBox={`0 0 ${width} ${TOP + PLOT_H + AXIS_H}`} role="img" aria-label={t('monthly.aria')}>
            {[0.5, 1].map((g) => (
              <line key={g} class="grid" x1={0} x2={width} y1={y(max * g)} y2={y(max * g)} />
            ))}
            <line class="baseline" x1={0} x2={width} y1={y(0)} y2={y(0)} />
            {months.map((m, i) => {
              const x = LEFT + i * STEP + (STEP - BAR) / 2;
              const segs = (
                [
                  ['r3', m.r3],
                  ['r4', m.r4],
                  ['r5', m.r5],
                ] as const
              ).filter(([, v]) => v > 0);
              let base = 0;
              const [yy, mm] = m.month.split('-');
              return (
                <g key={m.month}>
                  {segs.map(([cls, v], si) => {
                    const top = y(base + v);
                    const bottom = y(base) - (si > 0 ? GAP : 0);
                    base += v;
                    const h = Math.max(1, bottom - top);
                    const isTop = si === segs.length - 1;
                    // Only the top segment gets the rounded data-end.
                    return isTop ? (
                      <path key={cls} class={`mbar ${cls}`} d={roundedTop(x, top, BAR, h, Math.min(4, h))} />
                    ) : (
                      <rect key={cls} class={`mbar ${cls}`} x={x} y={top} width={BAR} height={h} />
                    );
                  })}
                  {(m === peak || m === latest) && m.total > 0 && (
                    <text class="bar-label" x={x + BAR / 2} y={y(m.total) - 6} text-anchor="middle">
                      {formatNumber(m.total)}
                    </text>
                  )}
                  {(mm === '01' || i === 0) && (
                    <text class="axis-label" x={x + BAR / 2} y={TOP + PLOT_H + 30} text-anchor="middle">
                      {yy}
                    </text>
                  )}
                  {i % 3 === 0 && (
                    <text class="axis-label" x={x + BAR / 2} y={TOP + PLOT_H + 14} text-anchor="middle">
                      {Number(mm)}
                    </text>
                  )}
                  <rect
                    class="hit"
                    x={LEFT + i * STEP}
                    y={TOP}
                    width={STEP}
                    height={PLOT_H}
                    onPointerEnter={() => setHover({ b: m, x: LEFT + i * STEP + STEP / 2 })}
                  />
                </g>
              );
            })}
            {hover && <line class="crosshair" x1={hover.x} x2={hover.x} y1={TOP} y2={TOP + PLOT_H} />}
          </svg>
          {hover && (
            <div class={`chart-tip ${flip ? 'is-flipped' : ''}`} style={{ left: `${hover.x}px` }} role="status">
              <b>{hover.b.month}</b>
              <span>{t('monthly.tipTotal', { n: formatNumber(hover.b.total) })}</span>
              {([5, 4, 3] as const).map((r) => (
                <span key={r}>
                  <i class={`swatch r${r}`} aria-hidden="true" /> {r}★ {formatNumber(hover.b[`r${r}`])}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>
      <details class="monthly-table">
        <summary class="small">{t('monthly.table')}</summary>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th scope="col">{t('monthly.month')}</th>
                <th scope="col">{t('monthly.total')}</th>
                <th scope="col">5★</th>
                <th scope="col">4★</th>
                <th scope="col">3★</th>
              </tr>
            </thead>
            <tbody>
              {[...months].reverse().map((m) => (
                <tr key={m.month}>
                  <th scope="row">{m.month}</th>
                  <td>{formatNumber(m.total)}</td>
                  <td>{m.r5}</td>
                  <td>{m.r4}</td>
                  <td>{m.r3}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}

function roundedTop(x: number, y: number, w: number, h: number, r: number): string {
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
}
