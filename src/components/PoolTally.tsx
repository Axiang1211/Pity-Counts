import { useRef, useState } from 'preact/hooks';
import type { MetadataIndex } from '../core/metadata';
import type { PoolAnalysis } from '../core/pity';
import { formatNumber, metaLang, t, useLocale } from '../i18n';
import { BannerInfo } from './BannerInfo';
import { ItemIcon } from './ItemIcon';
import { PoolStatsRows } from './PoolCard';
import { pityTone } from './pityTone';
import { historyHref } from './router';

export function PoolTally({ pool, meta, timezone }: { pool: PoolAnalysis; meta: MetadataIndex; timezone: number }) {
  const lang = metaLang(useLocale());
  const [selectedId, setSelectedId] = useState<string>();
  const [expanded, setExpanded] = useState(false);
  const detail = useRef<HTMLDivElement>(null);
  const pulls = [...pool.history].reverse().filter(h => h.record.rank === 5);
  const selected = pulls.find(h => h.record.id === selectedId) ?? pulls[0];
  const tracked = pool.rule.featuredRate !== undefined;
  const visible = expanded ? pulls : pulls.slice(0, 18);
  return <article class="card pool-tally">
    <header class="pool-head"><h3>{t(pool.rule.nameKey)}</h3><span class="muted small">{t('pool.total', { n: formatNumber(pool.total) })}</span></header>
    <div class="table-wrap"><table class="pool-table">
      <thead><tr><th scope="col">★</th><th scope="col">{t('pool.table.total')}</th><th scope="col">{t('pool.table.pct')}</th><th scope="col">{t('pool.table.avg')}</th></tr></thead>
      <tbody>{([5, 4] as const).map(rank => <PoolStatsRows key={rank} label={`${rank}★`} stats={rank === 5 ? pool.five : pool.four} total={pool.total} tracked={tracked} game={meta.game} cls={`r${rank}`} />)}</tbody>
    </table></div>
    <p class="muted small tally-hint">{t(pulls.length ? 'tally.hint' : 'history.empty')}</p>
    <div class="tally-pulls" aria-label={t('pool.fiveList')}>
      {visible.map(h => {
        const name = meta.displayName(h.record, lang);
        return <button key={h.record.id} type="button" class={`tally-pull ${selected === h ? 'is-selected' : ''}`} aria-pressed={selected === h}
          aria-label={`${name} · ${t('history.pityValue', { n: h.pity })} · ${h.record.time}`}
          title={`${name} (${h.pity}) · ${h.record.time}`} onClick={() => {
            setSelectedId(h.record.id);
            const el = detail.current;
            if (el && (el.getBoundingClientRect().bottom > window.innerHeight || el.getBoundingClientRect().top < 80)) {
              el.scrollIntoView({ block: 'nearest', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
            }
          }}>
          <ItemIcon record={h.record} meta={meta} name={name} size={32} /><b class={`pity-${pityTone(pool.rule, h.pity)}`}>({h.pity})</b>
        </button>;
      })}
    </div>
    {pulls.length > 18 && <button class="link-button small" type="button" onClick={() => setExpanded(!expanded)}>{expanded ? t('common.showLess') : t('common.showAll', { n: pulls.length })}</button>}
    {selected && <div class="tally-detail" ref={detail} aria-live="polite">
      <div class="tally-detail-title"><ItemIcon record={selected.record} meta={meta} name={meta.displayName(selected.record, lang)} size={36} />
        <strong>{meta.displayName(selected.record, lang)}</strong><b class={`pity-${pityTone(pool.rule, selected.pity)}`}>{t('history.pityValue', { n: selected.pity })}</b>
        {['won', 'lost', 'guaranteed'].includes(selected.outcome) && <span class={`tag tag-${selected.outcome}`}>{t(`pool.tag.${selected.outcome}`)}</span>}
      </div>
      <time class="muted small">{selected.record.time}</time>
      <BannerInfo record={selected.record} meta={meta} lang={lang} timezone={timezone} />
    </div>}
    <a class="link-small" href={historyHref(pool.rule.id)}>{t('pool.viewHistory')} →</a>
  </article>;
}
