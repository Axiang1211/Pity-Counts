import type { MetadataIndex } from '../core/metadata';
import type { PoolAnalysis, RarityStats } from '../core/pity';
import { expectedPullsPerFeatured } from '../core/probability';
import type { GameId } from '../core/types';
import { formatNumber, formatPercent, metaLang, t, useLocale } from '../i18n';
import { pityTone } from './pityTone';
import { historyHref } from './router';

export function guaranteeLabel(p: PoolAnalysis): string {
  if (p.rule.featuredRate === undefined) return t('pool.guarantee.none');
  if (p.guaranteeNext === null) return t('pool.guarantee.unknown');
  return p.guaranteeNext ? t('pool.guarantee.hard') : t('pool.guarantee.soft', { rate: Math.round(p.rule.featuredRate * 100) });
}

const fmtAvg = (v: number | null) => (v === null ? '—' : formatNumber(v, 2));
const pct = (n: number, total: number) => (total ? formatPercent(n / total, 2) : '—');

function Rows({ label, stats, total, tracked, game, cls }: { label: string; stats: RarityStats; total: number; tracked: boolean; game: GameId; cls: string }) {
  const trials = stats.wins + stats.losses;
  return (
    <>
      <tr class={`row-${cls}`}>
        <th scope="row">{label}</th>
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

export function PoolCard({ pool, meta, game }: { pool: PoolAnalysis; meta: MetadataIndex; game: GameId }) {
  const locale = useLocale();
  const lang = metaLang(locale);
  const { rule } = pool;
  const tracked = rule.featuredRate !== undefined;
  const pityFrac = Math.min(1, pool.pity / rule.hardPity);
  const softFrac = (rule.softPityStart - 1) / rule.hardPity;
  const expectedFeatured = expectedPullsPerFeatured(rule);
  const list = [...pool.fiveStars].reverse();

  return (
    <article class="card pool-card" data-kind={rule.kind}>
      <header class="pool-head">
        <h3>{t(rule.nameKey)}</h3>
        <a class="link-small" href={historyHref(rule.id)}>
          {t('pool.viewHistory')} →
        </a>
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
        {tracked && pool.lossStreak >= 2 && rule.kind === 'character' && <p class="muted small">{t('pool.lossStreak', { n: pool.lossStreak })}</p>}
      </div>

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
            <Rows label="5★" stats={pool.five} total={pool.total} tracked={tracked} game={game} cls="r5" />
            <Rows label="4★" stats={pool.four} total={pool.total} tracked={tracked} game={game} cls="r4" />
          </tbody>
        </table>
      </div>

      {list.length > 0 && (
        <ul class="five-chips" aria-label={t('pool.fiveList')}>
          {list.map((f) => {
            const outcome = !tracked || f.featured === undefined ? 'na' : f.guaranteed ? 'guaranteed' : f.featured ? 'won' : 'lost';
            return (
              <li
                key={f.record.id}
                class={`five-chip chip-${outcome}`}
                title={`${f.record.time}${outcome !== 'na' ? ` · ${t(`pool.tag.${outcome}`)}` : ''}`}
              >
                <span>{meta.displayName(f.record, lang)}</span>
                <b class={`pity-${pityTone(rule, f.pity)}`}>{f.pity}</b>
              </li>
            );
          })}
        </ul>
      )}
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
    </article>
  );
}
