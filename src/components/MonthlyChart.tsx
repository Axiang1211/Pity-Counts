import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { monthlyPulls, niceMax } from '../core/monthly';
import type { GachaRecord } from '../core/types';
import { formatNumber, t } from '../i18n';

const TOP = 16, HEIGHT = 230, BOTTOM = 64, AXIS = 42, PAD = 36;

export function MonthlyChart({ records }: { records: GachaRecord[] }) {
  const months = useMemo(() => monthlyPulls(records), [records]);
  const plot = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const [available, setAvailable] = useState(600);
  const [progress, setProgress] = useState(0);
  const [hover, setHover] = useState<number | null>(null);
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const resize = new ResizeObserver(() => setAvailable(Math.floor(el.getBoundingClientRect().width)));
    resize.observe(el);
    return () => resize.disconnect();
  }, [months.length]);
  useEffect(() => {
    const el = plot.current;
    if (!el) return;
    setProgress(0);
    setHover(null);
    let frame = 0;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    const show = () => {
      if (reduced.matches) { setProgress(1); return; }
      let start: number | undefined;
      const animate = (now: number) => {
        start ??= now;
        const p = Math.min(1, (now - start) / 1100);
        setProgress(1 - (1 - p) ** 3);
        if (p < 1) frame = requestAnimationFrame(animate);
      };
      frame = requestAnimationFrame(animate);
    };
    const onMotion = () => { if (reduced.matches) { cancelAnimationFrame(frame); setProgress(1); } };
    reduced.addEventListener('change', onMotion);
    const observer = new IntersectionObserver(entries => {
      if (entries.some(e => e.isIntersecting)) { observer.disconnect(); show(); }
    }, { threshold: 0.25 });
    observer.observe(el);
    return () => { observer.disconnect(); cancelAnimationFrame(frame); reduced.removeEventListener('change', onMotion); };
  }, [months]);
  if (!months.length) return null;
  const width = Math.max(available, months.length * 32 + PAD * 2);
  const step = (width - PAD * 2) / Math.max(1, months.length - 1);
  const x = (i: number) => months.length === 1 ? width / 2 : PAD + i * step;
  const max = niceMax(Math.max(...months.map(m => Math.max(m.r3, m.r4, m.r5))));
  const y = (v: number) => TOP + HEIGHT - v / max * HEIGHT;
  const ticks = [0, 0.25, 0.5, 0.75, 1];
  const peak = months.reduce((a, b) => b.total > a.total ? b : a);
  const active = months.filter(m => m.total > 0);
  const avg = active.reduce((s, m) => s + m.total, 0) / active.length;
  const selected = hover === null ? undefined : months[hover];
  const sc = scroller.current;
  const flip = hover !== null && !!sc && x(hover) > sc.scrollLeft + sc.clientWidth - 155;
  return <figure class="card chart-card monthly-chart">
    <figcaption><h3>{t('monthly.title')}</h3><span class="chart-legend">{([3, 4, 5] as const).map(r => <span key={r}><i class={`swatch r${r}`} aria-hidden="true" />{r}★</span>)}</span></figcaption>
    <p class="muted small monthly-summary">{t('monthly.summary', { avg: formatNumber(avg, 0), peak: peak.month, n: formatNumber(peak.total) })}</p>
    <div class="monthly-plot" ref={plot}>
      <svg class="chart monthly-axis" width={AXIS} height={TOP + HEIGHT + BOTTOM} aria-hidden="true">{ticks.map(g => <text key={g} class="axis-label" x={AXIS - 8} y={y(max * g) + 4} text-anchor="end">{formatNumber(max * g, Number.isInteger(max * g) ? 0 : 1)}</text>)}</svg>
      <div class="monthly-scroll" ref={scroller} onPointerLeave={() => setHover(null)}>
        <svg class="chart monthly-lines" width={width} height={TOP + HEIGHT + BOTTOM} viewBox={`0 0 ${width} ${TOP + HEIGHT + BOTTOM}`} role="img" aria-label={t('monthly.aria')}>
          {ticks.map(g => <line key={g} class={g ? 'grid' : 'baseline'} x1={0} x2={width} y1={y(max * g)} y2={y(max * g)} />)}
          {months.map((m, i) => <g key={m.month}><line class="grid month-grid" x1={x(i)} x2={x(i)} y1={TOP} y2={y(0)} /><text class="axis-label" transform={`translate(${x(i) + 3},${y(0) + 14}) rotate(-60)`} text-anchor="end">{m.month}</text></g>)}
          {([3, 4, 5] as const).map(r => {
            const line = months.map((m, i) => `${i ? 'L' : 'M'}${x(i)},${y(m[`r${r}`] * progress)}`).join(' ');
            return <g key={r} class={`monthly-series series-r${r}`}>
              <path class="series-area" d={`${line} L${x(months.length - 1)},${y(0)} L${x(0)},${y(0)} Z`} />
              <path class="series-line" d={line} />
              {months.map((m, i) => <circle key={m.month} cx={x(i)} cy={y(m[`r${r}`] * progress)} r={hover === i ? 4.5 : 3} />)}
            </g>;
          })}
          {months.map((m, i) => <rect key={m.month} class="hit" x={months.length === 1 ? 0 : Math.max(0, x(i) - step / 2)} y={TOP} width={months.length === 1 ? width : Math.min(width, x(i) + step / 2) - Math.max(0, x(i) - step / 2)} height={HEIGHT}
            onPointerEnter={() => setHover(i)} onClick={() => setHover(i)}><title>{`${m.month}: ${m.total} (3★ ${m.r3}, 4★ ${m.r4}, 5★ ${m.r5})`}</title></rect>)}
          {hover !== null && <line class="crosshair" x1={x(hover)} x2={x(hover)} y1={TOP} y2={y(0)} />}
        </svg>
        {selected && hover !== null && <div class={`chart-tip ${flip ? 'is-flipped' : ''}`} style={{ left: `${x(hover)}px` }} role="status"><b>{selected.month}</b><span>{t('monthly.tipTotal', { n: formatNumber(selected.total) })}</span>{([3, 4, 5] as const).map(r => <span key={r}><i class={`swatch r${r}`} aria-hidden="true" /> {r}★ {formatNumber(selected[`r${r}`])}</span>)}</div>}
      </div>
    </div>
    <details class="monthly-table"><summary class="small">{t('monthly.table')}</summary><div class="table-wrap"><table class="data-table"><thead><tr><th scope="col">{t('monthly.month')}</th><th scope="col">{t('monthly.total')}</th><th scope="col">5★</th><th scope="col">4★</th><th scope="col">3★</th></tr></thead><tbody>{[...months].reverse().map(m => <tr key={m.month}><th scope="row">{m.month}</th><td>{formatNumber(m.total)}</td><td>{m.r5}</td><td>{m.r4}</td><td>{m.r3}</td></tr>)}</tbody></table></div></details>
  </figure>;
}
