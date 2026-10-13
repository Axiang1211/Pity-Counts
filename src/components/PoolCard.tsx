import { useState } from 'preact/hooks';
import type { MetadataIndex } from '../core/metadata';
import type { PoolAnalysis } from '../core/pity';
import { expectedPullsPerFeatured } from '../core/probability';
import { formatNumber, formatPercent, metaLang, t, useLocale } from '../i18n';
import { ItemIcon } from './ItemIcon';

const COLLAPSED_COUNT = 8;

export function guaranteeLabel(p: PoolAnalysis): string {
  if (p.rule.featuredRate === undefined) return t('pool.guarantee.none');
  if (p.guaranteeNext === null) return t('pool.guarantee.unknown');
  return p.guaranteeNext ? t('pool.guarantee.hard') : t('pool.guarantee.soft', { rate: Math.round(p.rule.featuredRate * 100) });
}

export function PoolCard({ pool, meta }: { pool: PoolAnalysis; meta: MetadataIndex }) {
  const locale = useLocale();
  const lang = metaLang(locale);
  const [expanded, setExpanded] = useState(false);
  const { rule } = pool;
  const tracked = rule.featuredRate !== undefined;
  const pityFrac = Math.min(1, pool.pity / rule.hardPity);
  const softFrac = (rule.softPityStart - 1) / rule.hardPity;
  const winTrials = pool.wins + pool.losses;
  const expectedFeatured = expectedPullsPerFeatured(rule);
  const list = [...pool.fiveStars].reverse();
  const shown = expanded ? list : list.slice(0, COLLAPSED_COUNT);

  return (
    <article class="card pool-card" data-kind={rule.kind}>
      <header class="pool-head">
        <h3>{t(rule.nameKey)}</h3>
        <span class="muted">{t('pool.total', { n: formatNumber(pool.total) })}</span>
      </header>

      <div class="pity-meter" aria-label={t('pool.pityAria', { n: pool.pity, max: rule.hardPity })}>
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
        {tracked && pool.lossStreak >= 2 && rule.kind === 'character' && (
          <p class="muted small">{t('pool.lossStreak', { n: pool.lossStreak })}</p>
        )}
      </div>

      <dl class="pool-stats">
        <div>
          <dt>{t('pool.fiveCount')}</dt>
          <dd>{pool.fiveStars.length}</dd>
        </div>
        <div>
          <dt>{t('pool.avgPity')}</dt>
          <dd>{pool.avgPity === null ? '—' : formatNumber(pool.avgPity, 1)}</dd>
        </div>
        {tracked && (
          <div>
            <dt>{t('pool.winRate')}</dt>
            <dd>
              {winTrials ? formatPercent(pool.wins / winTrials, 0) : '—'}
              {winTrials > 0 && <span class="muted small"> ({pool.wins}/{winTrials})</span>}
            </dd>
          </div>
        )}
        {tracked && (
          <div>
            <dt>{t('pool.perFeatured')}</dt>
            <dd>
              {pool.pullsPerFeatured === null ? '—' : formatNumber(pool.pullsPerFeatured, 1)}
              {expectedFeatured && <span class="muted small"> / {formatNumber(expectedFeatured, 1)}</span>}
            </dd>
          </div>
        )}
        <div>
          <dt>{t('pool.fourCount')}</dt>
          <dd>{pool.fourStarCount}</dd>
        </div>
      </dl>

      {list.length > 0 && (
        <ol class="five-list" aria-label={t('pool.fiveList')}>
          {shown.map((f) => {
            const tag = f.featured === false ? 'lost' : f.featured ? (f.guaranteed ? 'guaranteed' : 'won') : 'na';
            return (
              <li key={f.record.id} class={`five-item five-${tag}`} title={`${f.record.time}`}>
                <span class="five-name">
                  <ItemIcon record={f.record} meta={meta} name={meta.displayName(f.record, lang)} size={26} />
                  <span>{meta.displayName(f.record, lang)}</span>
                </span>
                <span class="five-bar" aria-hidden="true">
                  <span style={{ width: `${Math.min(100, (f.pity / rule.hardPity) * 100)}%` }} />
                </span>
                <span class="five-pity">{f.pity}</span>
                {tracked && tag !== 'na' && <span class={`tag tag-${tag}`}>{t(`pool.tag.${tag}`)}</span>}
              </li>
            );
          })}
        </ol>
      )}
      {list.length > COLLAPSED_COUNT && (
        <button type="button" class="link-button" onClick={() => setExpanded(!expanded)}>
          {expanded ? t('common.showLess') : t('common.showAll', { n: list.length })}
        </button>
      )}
      {pool.firstTime && (
        <p class="muted small">
          {t('pool.range', { from: pool.firstTime.slice(0, 10), to: (pool.lastTime ?? '').slice(0, 10) })}
        </p>
      )}
    </article>
  );
}
