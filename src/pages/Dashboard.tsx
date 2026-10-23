import { useEffect, useMemo, useState } from 'preact/hooks';
import { AccountBar } from '../components/AccountBar';
import { DriveSync } from '../components/DriveSync';
import { ExportPanel } from '../components/ExportPanel';
import { Highlights } from '../components/Highlights';
import { LuckCard } from '../components/LuckCard';
import { MonthlyChart } from '../components/MonthlyChart';
import { PoolTally } from '../components/PoolTally';
import { PoolCard } from '../components/PoolCard';
import { PromoSlot } from '../components/PromoSlot';
import { href } from '../components/router';
import { ShareDialog } from '../components/ShareDialog';
import { SiteStats } from '../components/SiteStats';
import { StalenessBanner } from '../components/StalenessBanner';
import { config } from '../config';
import { PULL_COST } from '../core/games';
import { findHighlights } from '../core/highlights';
import { analyseAccount } from '../core/pity';
import { evaluateLuck } from '../core/probability';
import { isAuthKeyExpired } from '../core/staleness';
import { sitePercentile } from '../core/stats';
import { formatNumber, formatPercent, t, useLocale } from '../i18n';
import { accountsFor, currentAccount, ensureGlobalStats, useStore } from '../state/store';
import { useRefetch } from './useRefetch';

export function Dashboard() {
  useLocale();
  const s = useStore((x) => x);
  const game = s.game;
  const meta = s.metas[game];
  const accounts = accountsFor(s, game);
  const account = currentAccount(s, game);
  const [sharing, setSharing] = useState(false);
  const [summaryExpanded, setSummaryExpanded] = useState(true);
  const refetch = useRefetch();

  useEffect(() => {
    if (config.statsEnabled) void ensureGlobalStats(game);
  }, [game]);

  const analysis = useMemo(() => (account && meta ? analyseAccount(account, meta) : undefined), [account, meta]);
  const luck = useMemo(() => (analysis ? evaluateLuck(analysis.pools) : undefined), [analysis]);
  const highlights = useMemo(() => (analysis ? findHighlights(analysis.pools) : []), [analysis]);

  if (!s.ready || !meta) return <p class="loading">{t('common.loading')}</p>;

  if (!account || !analysis || !luck) {
    return (
      <section class="empty-state card">
        <img class="hero-logo" src="/brand/logo-256.webp" srcset="/brand/logo-512.webp 2x" width="140" height="140" alt="" />
        <h1>{t('dashboard.emptyTitle', { game: t(`game.${game}`) })}</h1>
        <p>{t('dashboard.emptyBody')}</p>
        <div class="button-row">
          <a class="button button-primary" href={href('import')}>
            <span class="icon-optical-play" aria-hidden="true">▶</span>
            <span>{t('dashboard.importCta')}</span>
          </a>
          <a class="button" href={href('guide')}>
            {t('dashboard.guideCta')}
          </a>
        </div>
      </section>
    );
  }

  const characterPool = analysis.pools.find((p) => p.rule.kind === 'character');
  const global = s.globalStats[game];
  const sitePct =
    global && characterPool?.avgPity != null && global.pools[characterPool.rule.id]
      ? sitePercentile(global.pools[characterPool.rule.id]!, characterPool.avgPity)
      : null;
  const trials = analysis.pools.reduce((sum, p) => sum + p.wins + p.losses, 0);
  const wins = analysis.pools.reduce((sum, p) => sum + p.wins, 0);
  const canRefetch = !!account.savedUrl && !isAuthKeyExpired(account.savedUrl.savedAt);
  const metaStale = meta.lastBannerEnd > 0 && Date.now() - meta.lastBannerEnd > 14 * 24 * 3600 * 1000;
  const avgPityStr = luck.avgPity === null ? '—' : formatNumber(luck.avgPity, 1);
  const winRateStr = trials ? formatPercent(wins / trials, 0) : '—';

  return (
    <div class="dashboard">
      <div class="dashboard-top">
        <AccountBar accounts={accounts} current={account} />
        <div class="button-row">
          {canRefetch && (
            <button type="button" class="button" onClick={() => refetch.run(account)} disabled={refetch.busy}>
              {refetch.busy ? t('import.fetching', { n: refetch.progress }) : t('dashboard.refresh')}
            </button>
          )}
          <a class="button" href={href('import')}>
            {t('nav.import')}
          </a>
          <button type="button" class="button button-primary" onClick={() => setSharing(true)}>
            {t('share.open')}
          </button>
        </div>
      </div>
      <StalenessBanner account={account} />
      <DriveSync quiet />
      {metaStale && <p class="notice small">{t('dashboard.metaStale')}</p>}

      <div class={`pull-summary ${summaryExpanded ? 'is-expanded' : ''}`}>
        <button
          type="button"
          class="pull-summary-pill"
          aria-expanded={summaryExpanded}
          onClick={() => setSummaryExpanded(!summaryExpanded)}
        >
          <span>• {t('summary.totalPulls')} <b>{formatNumber(analysis.totalPulls)}</b></span>
          <span>• {t('summary.fiveStars')} <b>{formatNumber(analysis.totalFiveStars)}</b></span>
          <span>• {t('summary.avgPity')} <b>{avgPityStr}</b></span>
          <span>• {t('summary.winRate')} <b>{winRateStr}</b></span>
          <span class="tray-chevron" aria-hidden="true">{summaryExpanded ? '⌃' : '⌄'}</span>
        </button>

        <div class="pull-summary-body">
          <div class="pull-summary-inner">
            <section class="summary-grid" aria-label={t('summary.label')}>
              <div class="stat-tile bento-amber">
                <span class="stat-label">{t('summary.totalPulls')}</span>
                <span class="stat-value">{formatNumber(analysis.totalPulls)}</span>
                <span class="muted small">
                  {t('summary.spent', { n: formatNumber(analysis.totalPulls * PULL_COST), currency: t(`currency.${game}`) })}
                </span>
              </div>
              <div class="stat-tile bento-coral">
                <span class="stat-label">{t('summary.fiveStars')}</span>
                <span class="stat-value">{formatNumber(analysis.totalFiveStars)}</span>
              </div>
              <div class="stat-tile bento-sky">
                <span class="stat-label">{t('summary.avgPity')}</span>
                <span class="stat-value">{avgPityStr}</span>
              </div>
              <div class="stat-tile bento-emerald">
                <span class="stat-label">{t('summary.winRate')}</span>
                <span class="stat-value">{winRateStr}</span>
              </div>
            </section>
          </div>
        </div>
      </div>

      <div class="dashboard-grid">
        <LuckCard luck={luck} sitePercentile={sitePct} />
        <Highlights items={highlights} meta={meta} />
      </div>

      <section aria-labelledby="pools-title">
        <h2 id="pools-title" class="section-title">{t('dashboard.pools')}</h2>
        <div class="pool-grid">
          {analysis.pools.map((p) => (
            <PoolCard key={p.rule.id} pool={p} meta={meta} game={game} />
          ))}
        </div>
      </section>

      <section aria-labelledby="charts-title">
        <h2 id="charts-title" class="section-title">{t('dashboard.charts')}</h2>
        <MonthlyChart records={account.records} />
        <div class="tally-grid">
          {analysis.pools
            .filter((p) => p.total > 0)
            .map((p) => (
              <PoolTally key={`${account.key}:${p.rule.id}`} pool={p} meta={meta} timezone={account.timezone} />
            ))}
        </div>
      </section>

      {global && <SiteStats stats={global} pools={analysis.pools} />}

      <section class="card" aria-labelledby="export-title">
        <h2 id="export-title" class="card-title">{t('export.title')}</h2>
        <p class="muted">{t('export.body')}</p>
        <ExportPanel account={account} all={s.accounts} metas={s.metas} />
      </section>

      <PromoSlot placement="dashboard" game={game} />

      {sharing && (
        <ShareDialog account={account} analysis={analysis} luck={luck} meta={meta} onClose={() => setSharing(false)} />
      )}
    </div>
  );
}
