import { useMemo, useState } from 'preact/hooks';
import { AccountBar } from '../components/AccountBar';
import { ItemIcon } from '../components/ItemIcon';
import { PityBars } from '../components/PityBars';
import { pityTone } from '../components/pityTone';
import { RarityDonut } from '../components/RarityDonut';
import { historyPool, href } from '../components/router';
import { PULL_COST } from '../core/games';
import type { MetadataIndex } from '../core/metadata';
import { analysePool, type HistoryRow, type PoolAnalysis, sortRecords } from '../core/pity';
import type { GameId, MetaLang } from '../core/types';
import { formatNumber, formatPercent, metaLang, t, useLocale } from '../i18n';
import { accountsFor, currentAccount, useStore } from '../state/store';

const PAGE = 100;

export function kindLabel(row: Pick<HistoryRow, 'kind' | 'record'>, game: GameId): string {
  if (row.kind === 'character') return t(`pool.row.char.${game}`);
  if (row.kind === 'weapon') return t(`pool.row.weapon.${game}`);
  if (row.kind === 'bangboo') return t('history.kind.bangboo');
  return row.record.itemType || '—';
}

function Row({ row, pool, meta, lang, game, tz }: { row: HistoryRow; pool: PoolAnalysis; meta: MetadataIndex; lang: MetaLang; game: GameId; tz: number }) {
  const { record } = row;
  const name = meta.displayName(record, lang);
  const banners = record.rank >= 4 ? meta.bannersAt(record, tz) : [];
  const featured = [...new Set(banners.flatMap((b) => b.up5))];
  const showOutcome = row.outcome === 'won' || row.outcome === 'lost' || row.outcome === 'guaranteed';
  return (
    <tr class={`row-r${record.rank}`}>
      <td class="cell-time">{record.time}</td>
      <td class="cell-name">
        <span class="name-wrap">
          <span class="history-star-slot" aria-hidden="true">
            {record.rank === 5 ? <span class="icon-optical-star r5-star">★</span> : null}
          </span>
          <ItemIcon record={record} meta={meta} name={name} size={28} />
          <span>{name}</span>
        </span>
      </td>
      <td>
        <span class="rank-stars" aria-label={t('history.rankAria', { n: record.rank })}>
          {record.rank}<span class="icon-optical-star" aria-hidden="true">★</span>
        </span>
      </td>
      <td class="cell-type">{kindLabel(row, game)}</td>
      <td>
        {record.rank >= 4 ? (
          <>
            {showOutcome && <span class={`tag tag-${row.outcome}`}>{t(`pool.tag.${row.outcome}`)}</span>}
            <b class={record.rank === 5 ? `pity-${pityTone(pool.rule, row.pity)}` : undefined}>{row.pity}</b>
          </>
        ) : (
          <span class="muted">—</span>
        )}
      </td>
      <td>{formatNumber(row.roll)}</td>
      <td class="cell-banner">
        {featured.length ? (
          <span class="banner-icons">
            {featured.map((id) => {
              const n = meta.displayName({ itemId: id, name: '' }, lang);
              return (
                <span key={id} title={n}>
                  <ItemIcon record={{ itemId: id, rank: 5 }} meta={meta} name={n} size={24} />
                </span>
              );
            })}
          </span>
        ) : (
          <span class="muted">—</span>
        )}
      </td>
    </tr>
  );
}

export function HistoryPage() {
  const lang = metaLang(useLocale());
  const s = useStore((x) => x);
  const game = s.game;
  const meta = s.metas[game];
  const account = currentAccount(s, game);
  const poolId = historyPool();
  const rule = meta?.definition.pools.find((p) => p.id === poolId);

  const [ranks, setRanks] = useState<Record<3 | 4 | 5, boolean>>({ 5: true, 4: true, 3: true });
  const [newestFirst, setNewestFirst] = useState(true);
  const [limit, setLimit] = useState(PAGE);

  const pool = useMemo(
    () => (account && meta && rule ? analysePool(rule, sortRecords([...account.records]), meta, account.timezone) : undefined),
    [account, meta, rule],
  );
  const rows = useMemo(() => {
    if (!pool) return [];
    const list = pool.history.filter((r) => ranks[r.record.rank]);
    return newestFirst ? list.reverse() : list;
  }, [pool, ranks, newestFirst]);

  const back = (
    <a class="link-small back-link" href={href('dashboard')}>
      ← {t('history.back')}
    </a>
  );

  if (!s.ready || !meta) return <p class="loading">{t('common.loading')}</p>;
  if (!rule) {
    return (
      <section class="card">
        {back}
        <p>{t('history.notFound')}</p>
      </section>
    );
  }
  if (!account || !pool) {
    return (
      <section class="card">
        {back}
        <h1>{t(rule.nameKey)}</h1>
        <p>{t('dashboard.emptyBody')}</p>
        <a class="button button-primary" href={href('import')}>
          {t('dashboard.importCta')}
        </a>
      </section>
    );
  }

  const tracked = rule.featuredRate !== undefined;
  const trials = pool.wins + pool.losses;
  const counts = { 5: pool.five.count, 4: pool.four.count, 3: pool.total - pool.five.count - pool.four.count };
  const toggle = (rank: 3 | 4 | 5) => {
    setRanks({ ...ranks, [rank]: !ranks[rank] });
    setLimit(PAGE);
  };

  return (
    <div class="history-page">
      <div class="dashboard-top">
        <div>
          {back}
          <h1 class="history-title">{t(rule.nameKey)}</h1>
        </div>
        <AccountBar accounts={accountsFor(s, game)} current={account} />
      </div>

      <section class="summary-grid" aria-label={t('summary.label')}>
        <div class="stat-tile bento-amber">
          <span class="stat-label">{t('summary.totalPulls')}</span>
          <span class="stat-value">{formatNumber(pool.total)}</span>
          <span class="muted small">{t('summary.spent', { n: formatNumber(pool.total * PULL_COST), currency: t(`currency.${game}`) })}</span>
        </div>
        <div class="stat-tile bento-coral">
          <span class="stat-label">{t('pool.pity')}</span>
          <span class="stat-value">
            {pool.pity}
            <span class="muted small"> / {rule.hardPity}</span>
          </span>
          <span class="muted small">{t('pool.pity4', { n: pool.pity4 })}</span>
        </div>
        <div class="stat-tile bento-sky">
          <span class="stat-label">{t('summary.avgPity')}</span>
          <span class="stat-value">{pool.avgPity === null ? '—' : formatNumber(pool.avgPity, 1)}</span>
          <span class="muted small">{t('history.fiveCount', { n: formatNumber(pool.five.count) })}</span>
        </div>
        <div class="stat-tile bento-emerald">
          <span class="stat-label">{t('summary.winRate')}</span>
          <span class="stat-value">{tracked && trials ? formatPercent(pool.wins / trials, 0) : '—'}</span>
          {tracked && trials > 0 && <span class="muted small">{t('history.winCount', { won: pool.wins, n: trials })}</span>}
        </div>
      </section>

      <div class="history-charts">
        <RarityDonut counts={counts} />
        <PityBars pool={pool} meta={meta} />
      </div>

      <section class="card" aria-labelledby="history-table-title">
        <div class="history-toolbar">
          <h2 id="history-table-title" class="card-title">
            {t('history.tableTitle')}
          </h2>
          <div class="segmented" role="group" aria-label={t('history.filter')}>
            {([5, 4, 3] as const).map((rank) => {
              const selected = ranks[rank];
              return (
                <button
                  key={rank}
                  type="button"
                  class={`filter-chip ${selected ? 'is-selected' : ''}`}
                  aria-pressed={selected}
                  onClick={() => toggle(rank)}
                >
                  <span class="check-icon" aria-hidden="true">✓</span>
                  <span class={`swatch r${rank}`} aria-hidden="true" />
                  <span>{rank}<span class="icon-optical-star" aria-hidden="true">★</span></span>
                </button>
              );
            })}
          </div>
        </div>
        <div class="table-wrap">
          <table class="data-table history-table">
            <thead>
              <tr>
                <th scope="col">
                  <button
                    type="button"
                    class="link-button"
                    onClick={() => setNewestFirst(!newestFirst)}
                    aria-label={newestFirst ? t('history.sortOldest') : t('history.sortNewest')}
                  >
                    {t('history.col.time')} {newestFirst ? '↓' : '↑'}
                  </button>
                </th>
                <th scope="col">{t('history.col.name')}</th>
                <th scope="col">{t('history.col.rank')}</th>
                <th scope="col">{t('history.col.type')}</th>
                <th scope="col">{t('history.col.pity')}</th>
                <th scope="col">{t('history.col.roll')}</th>
                <th scope="col">{t('history.col.banner')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.slice(0, limit).map((row) => (
                <Row key={row.record.id} row={row} pool={pool} meta={meta} lang={lang} game={game} tz={account.timezone} />
              ))}
            </tbody>
          </table>
        </div>
        {rows.length === 0 && <p class="muted">{t('history.empty')}</p>}
        {rows.length > limit && (
          <div class="button-row history-more">
            <button type="button" class="button" onClick={() => setLimit(limit + PAGE * 5)}>
              {t('history.more', { n: formatNumber(Math.min(PAGE * 5, rows.length - limit)) })}
            </button>
            <button type="button" class="link-button" onClick={() => setLimit(rows.length)}>
              {t('history.all', { n: formatNumber(rows.length) })}
            </button>
          </div>
        )}
      </section>
    </div>
  );
}
