import { useEffect, useRef, useState } from 'preact/hooks';
import { config } from '../config';
import type { MetadataIndex } from '../core/metadata';
import type { AccountAnalysis, PoolAnalysis } from '../core/pity';
import type { LuckResult } from '../core/probability';
import { canvasToBlob, drawShareCard, maskUid, shareOrDownload, type ShareCardData } from '../core/share';
import type { Account } from '../core/types';
import { formatNumber, formatPercent, metaLang, t, useLocale } from '../i18n';
import { toast } from '../state/store';

/** Compact guarantee state for the share card: "大保底", "50/50", "75/25", "?" or nothing. */
function shortStatus(p: PoolAnalysis): string {
  const rate = p.rule.featuredRate;
  if (rate === undefined) return '';
  if (p.guaranteeNext === null) return '?';
  if (p.guaranteeNext) return t('share.statusHard');
  const r = Math.round(rate * 100);
  return `${r}/${100 - r}`;
}

function cssVar(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

export function ShareDialog(props: {
  account: Account;
  analysis: AccountAnalysis;
  luck: LuckResult;
  meta: MetadataIndex;
  onClose: () => void;
}) {
  const { account, analysis, luck, meta, onClose } = props;
  const locale = useLocale();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [busy, setBusy] = useState(false);
  const [logo, setLogo] = useState<HTMLImageElement>();

  useEffect(() => {
    const img = new Image();
    img.onload = () => setLogo(img);
    img.src = '/brand/logo-512.webp';
  }, []);

  useEffect(() => {
    dialogRef.current?.showModal();
  }, []);

  useEffect(() => {
    if (!canvasRef.current) return;
    const lang = metaLang(locale);
    const trials = analysis.pools.reduce((s, p) => s + p.wins + p.losses, 0);
    const wins = analysis.pools.reduce((s, p) => s + p.wins, 0);
    const recent = analysis.pools
      .flatMap((p) => p.fiveStars.map((f) => ({ ...f, pool: p })))
      .sort((a, b) => (a.record.id < b.record.id ? 1 : -1))
      .slice(0, 10)
      .map((f) => ({ name: meta.displayName(f.record, lang), pity: f.pity, featured: f.featured }));
    const data: ShareCardData = {
      title: t('app.name'),
      gameName: t(`game.${account.game}`),
      uidLabel: `UID ${maskUid(account.uid)}`,
      tier: luck.tier,
      tierCaption: `${t(`luck.tier.${luck.tier}`)} · ${t('luck.beat', { pct: formatPercent(luck.percentile, 0) })}`,
      stats: [
        { label: t('summary.totalPulls'), value: formatNumber(analysis.totalPulls) },
        { label: t('summary.fiveStars'), value: formatNumber(analysis.totalFiveStars) },
        { label: t('summary.avgPity'), value: luck.avgPity === null ? '—' : formatNumber(luck.avgPity, 1) },
        { label: t('summary.winRate'), value: trials ? formatPercent(wins / trials, 0) : '—' },
      ],
      pools: analysis.pools
        .filter((p) => p.total > 0 && p.rule.kind !== 'beginner')
        .map((p) => ({ name: t(p.rule.nameKey), pity: p.pity, hardPity: p.rule.hardPity, status: shortStatus(p) })),
      recentHeading: t('share.recent'),
      recent,
      footer: `${config.siteUrl} · ${t('share.footer')}`,
      logo,
      theme: {
        from: cssVar('--share-from') || '#101626',
        to: cssVar('--share-to') || '#26304a',
        accent: cssVar('--share-accent') || '#e8c26a',
        text: '#ffffff',
        muted: 'rgba(255,255,255,0.72)',
        card: 'rgba(255,255,255,0.10)',
      },
    };
    drawShareCard(canvasRef.current, data);
  }, [locale, account, analysis, luck, meta, logo]);

  const share = async () => {
    if (!canvasRef.current) return;
    setBusy(true);
    try {
      const blob = await canvasToBlob(canvasRef.current);
      const how = await shareOrDownload(blob, `pity-counts-${account.game}.png`, t('share.text'));
      if (how === 'downloaded') toast('success', t('share.downloaded'));
    } catch {
      toast('error', t('share.failed'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <dialog ref={dialogRef} class="dialog share-dialog" onClose={onClose}>
      <h2>{t('share.title')}</h2>
      <canvas ref={canvasRef} class="share-preview" aria-label={t('share.previewAria')} />
      <div class="dialog-actions">
        <button type="button" class="button" onClick={() => dialogRef.current?.close()}>
          {t('common.close')}
        </button>
        <button type="button" class="button button-primary" onClick={share} disabled={busy}>
          {t('share.action')}
        </button>
      </div>
    </dialog>
  );
}
