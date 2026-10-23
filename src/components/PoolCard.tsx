import { useState } from 'preact/hooks';
import type { MetadataIndex } from '../core/metadata';
import type { PoolAnalysis, RarityStats } from '../core/pity';
import { expectedPullsPerFeatured } from '../core/probability';
import type { GameId } from '../core/types';
import { formatNumber, formatPercent, metaLang, t, useLocale } from '../i18n';
import { ItemIcon } from './ItemIcon';
import { pityTone } from './pityTone';
import { historyHref } from './router';

export function guaranteeLabel(p: PoolAnalysis): string {
  if (p.rule.featuredRate === undefined) return t('pool.guarantee.none');
  if (p.guaranteeNext === null) return t('pool.guarantee.unknown');
  return p.guaranteeNext ? t('pool.guarantee.hard') : t('pool.guarantee.soft', { rate: Math.round(p.rule.featuredRate * 100) });
}

const fmtAvg = (v: number | null) => (v === null ? '—' : formatNumber(v, 2));
const pct = (n: number, total: number) => (total ? formatPercent(n / total, 2) : '—');

export function PoolStatsRows({ label, stats, total, tracked, game, cls }: { label: string; stats: RarityStats; total: number; tracked: boolean; game: GameId; cls: string }) {
  const trials = stats.wins + stats.losses;
  return (
    <>
      <tr class={`row-${cls}`}>
        <th scope="row">
          <span class="icon-optical-star" aria-hidden="true">★</span> {label.replace('★', '')}
        </th>
        <td>{formatNumber(stats.count)}</td>
        <td>{pct(stats.count, total)}</td>
        <td>{fmtAvg(stats.avgPity)}</td>
      </tr>
      {cls === 'r4' && (
        <>
          <tr class="row-sub">
            <th scope="row">└ {t(`pool.row.char.${game}`)}</th>
            <td>{formatNumber(stats.characters.count)}</td>
            <td>{pct(stats.characters.count, total)}</td>
            <td>{fmtAvg(stats.characters.avgPity)}</td>
          </tr>
          <tr class="row-sub">
            <th scope="row">└ {t(`pool.row.weapon.${game}`)}</th>
            <td>{formatNumber(stats.weapons.count)}</td>
            <td>{pct(stats.weapons.count, total)}</td>
            <td>{fmtAvg(stats.weapons.avgPity)}</td>
          </tr>
        </>
      )}
      {tracked && (
        <tr class="row-sub">
          <th scope="row">└ {t('pool.row.win')}</th>
          <td>{formatNumber(stats.wins)}</td>
          <td>{trials ? formatPercent(stats.wins / trials, 2) : '—'}</td>
          <td />
        </tr>
      )}
    </>
  );
}

const OVERLAP_PREVIEW = 6;
const LIST_PREVIEW = 8;

export function PoolCard({ pool, meta, game }: { pool: PoolAnalysis; meta: MetadataIndex; game: GameId }) {
  const locale = useLocale();
  const lang = metaLang(locale);
  const { rule } = pool;
  const tracked = rule.featuredRate !== undefined;
  const pityFrac = Math.min(1, pool.pity / rule.hardPity);
  const softFrac = (rule.softPityStart - 1) / rule.hardPity;
  const expectedFeatured = expectedPullsPerFeatured(rule);
  const list = [...pool.fiveStars].reverse();
  const [overlapExpanded, setOverlapExpanded] = useState(false);
  const [showAllFive, setShowAllFive] = useState(false);
  const [trayOpen, setTrayOpen] = useState(false);

  const inSoftOrGuarantee = pool.pity >= rule.softPityStart || pool.guaranteeNext === true;
  const overlapItems = overlapExpanded ? list.slice(0, 12) : list.slice(0, OVERLAP_PREVIEW);
  const overflowCount = Math.max(0, list.length - OVERLAP_PREVIEW);
  const visibleFive = showAllFive ? list : list.slice(0, LIST_PREVIEW);

  return (
    <div class="pool-card-shell">
      <article class="card pool-card hero-main-card" data-kind={rule.kind}>
        <header class="pool-head">
          <div>
            <h3>{t(rule.nameKey)}</h3>
            <span class="muted small">{t('pool.total', { n: formatNumber(pool.total) })}</span>
          </div>
          <a class="link-small pool-history-btn" href={historyHref(rule.id)}>
            <span>{t('pool.viewHistory')}</span>
            <span class="icon-optical-play" aria-hidden="true">→</span>
          </a>
        </header>

        <div
          class={`pity-meter progress-card ${inSoftOrGuarantee ? 'is-complete' : ''}`}
          style={{ '--progress': (pityFrac * 100).toFixed(1) } as Record<string, string | number>}
          aria-label={t('pool.pityAria', { n: pool.pity, max: rule.hardPity })}
        >
          <div class="pity-number">
            <span class="pity-value">{pool.pity}</span>
            <span class="muted">/ {rule.hardPity}</span>
            <span class="pity-caption">{t('pool.pity')}</span>
          </div>
          <div class="bar">
            <div class="bar-fill" style={{ width: `${pityFrac * 100}%` }} />
            <div class="bar-mark" style={{ left: `${softFrac * 100}%` }} title={t('pool.softPity', { n: rule.softPityStart })} />
          </div>
          <div class="pity-sub">
            <span class={`chip ${pool.guaranteeNext ? 'chip-accent' : ''}`}>{guaranteeLabel(pool)}</span>
            <span class="muted">{t('pool.pity4', { n: pool.pity4 })}</span>
          </div>
          {tracked && pool.lossStreak >= 2 && rule.kind === 'character' && <p class="muted small">{t('pool.lossStreak', { n: pool.lossStreak })}</p>}
        </div>

        <div class="pool-bento-metrics">
          <div class="bento-mini">
            <span class="muted small">5<span class="icon-optical-star" aria-hidden="true">★</span> {t('pool.table.total')}</span>
            <strong>{formatNumber(pool.five.count)}</strong>
          </div>
          <div class="bento-mini">
            <span class="muted small">{t('pool.table.avg')}</span>
            <strong>{fmtAvg(pool.five.avgPity)}</strong>
          </div>
          {tracked && (
            <div class="bento-mini">
              <span class="muted small">{t('pool.row.win')}</span>
              <strong>
                {pool.five.wins + pool.five.losses ? formatPercent(pool.five.wins / (pool.five.wins + pool.five.losses), 0) : '—'}
              </strong>
            </div>
          )}
          <div class="bento-mini">
            <span class="muted small">4<span class="icon-optical-star" aria-hidden="true">★</span> {t('pool.table.total')}</span>
            <strong>{formatNumber(pool.four.count)}</strong>
          </div>
        </div>

        {list.length > 1 && (
          <div
            class={`avatar-row ${overlapExpanded ? 'is-expanded' : ''}`}
            role="button"
            tabIndex={0}
            aria-expanded={overlapExpanded}
            onClick={() => setOverlapExpanded(!overlapExpanded)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                setOverlapExpanded(!overlapExpanded);
              }
            }}
          >
            {overlapItems.map((f) => {
              const name = meta.displayName(f.record, lang);
              return (
                <div key={f.record.id} class="avatar-item" title={`${name} (${f.pity})`}>
                  <ItemIcon record={f.record} meta={meta} name={name} size={32} />
                  <span class="avatar-name">{name}</span>
                </div>
              );
            })}
            {!overlapExpanded && overflowCount > 0 && (
              <span class="avatar-more">+{overflowCount}</span>
            )}
          </div>
        )}

        {list.length > 0 && (
          <ul class="five-chips" aria-label={t('pool.fiveList')}>
            {visibleFive.map((f) => {
              const outcome = !tracked || f.featured === undefined ? 'na' : f.guaranteed ? 'guaranteed' : f.featured ? 'won' : 'lost';
              const name = meta.displayName(f.record, lang);
              return (
                <li
                  key={f.record.id}
                  class={`five-chip chip-${outcome}`}
                  title={`${f.record.time}${outcome !== 'na' ? ` · ${t(`pool.tag.${outcome}`)}` : ''}`}
                >
                  <ItemIcon record={f.record} meta={meta} name={name} size={24} />
                  <span class="five-chip-name">{name}</span>
                  <span class="five-inline-bar" aria-hidden="true">
                    <span class={`pity-bg-${pityTone(rule, f.pity)}`} style={{ width: `${Math.min(100, (f.pity / rule.hardPity) * 100)}%` }} />
                  </span>
                  <b class={`pity-${pityTone(rule, f.pity)}`}>{f.pity}</b>
                  {tracked && outcome !== 'na' && <span class={`tag tag-${outcome}`}>{t(`pool.tag.${outcome}`)}</span>}
                </li>
              );
            })}
          </ul>
        )}
        {list.length > LIST_PREVIEW && (
          <button type="button" class="link-button small" onClick={() => setShowAllFive(!showAllFive)}>
            {showAllFive ? t('common.showLess') : t('common.showAll', { n: list.length })}
          </button>
        )}
      </article>

      <div class={`card-tray ${trayOpen ? 'is-open' : ''}`}>
        <button
          type="button"
          class="card-tray-trigger"
          aria-expanded={trayOpen}
          onClick={() => setTrayOpen(!trayOpen)}
        >
          <span>{t('pool.traySummary')}</span>
          <span class="tray-chevron" aria-hidden="true">{trayOpen ? '⌃' : '⌄'}</span>
        </button>
        <div class="card-tray-body">
          <div class="card-tray-inner">
            <div class="table-wrap">
              <table class="pool-table">
                <thead>
                  <tr>
                    <th scope="col">{t('pool.total', { n: formatNumber(pool.total) })}</th>
                    <th scope="col">{t('pool.table.total')}</th>
                    <th scope="col">{t('pool.table.pct')}</th>
                    <th scope="col">{t('pool.table.avg')}</th>
                  </tr>
                </thead>
                <tbody>
                  <PoolStatsRows label="5★" stats={pool.five} total={pool.total} tracked={tracked} game={game} cls="r5" />
                  <PoolStatsRows label="4★" stats={pool.four} total={pool.total} tracked={tracked} game={game} cls="r4" />
                </tbody>
              </table>
            </div>
            {tracked && pool.pullsPerFeatured !== null && (
              <p class="muted small">
                {t('pool.perFeaturedLine', {
                  n: formatNumber(pool.pullsPerFeatured, 1),
                  exp: expectedFeatured ? formatNumber(expectedFeatured, 1) : '—',
                })}
              </p>
            )}
            {pool.firstTime && (
              <p class="muted small">{t('pool.range', { from: pool.firstTime.slice(0, 10), to: (pool.lastTime ?? '').slice(0, 10) })}</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
