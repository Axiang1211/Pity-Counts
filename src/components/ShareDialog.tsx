import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { config } from '../config';
import { findHighlights } from '../core/highlights';
import type { MetadataIndex } from '../core/metadata';
import type { AccountAnalysis, PoolAnalysis } from '../core/pity';
import type { LuckResult } from '../core/probability';
import { canvasToBlob, drawShareCard, maskUid, shareOrDownload, type ShareCardData, type ShareMvpData } from '../core/share';
import type { Account, GachaRecord } from '../core/types';
import { formatNumber, formatPercent, metaLang, t, useLocale } from '../i18n';
import { toast } from '../state/store';
import { ItemIcon } from './ItemIcon';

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

/** Upgrade Fandom thumbnail URL to higher resolution for crisp canvas rendering. */
function hiResIconUrl(url: string): string {
  if (url.includes('static.wikia.nocookie.net') && url.includes('/scale-to-width-down/')) {
    return url.replace(/\/scale-to-width-down\/\d+/, '/scale-to-width-down/512');
  }
  return url;
}

/** Load an external or local image with CORS enabled so the canvas is never tainted. */
function loadCorsImage(url: string): Promise<HTMLImageElement | undefined> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.referrerPolicy = 'no-referrer';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(undefined);
    img.src = url;
  });
}

type UidMode = 'masked' | 'full' | 'hidden';

interface MvpOption {
  id: string;
  label: string;
  badge: string;
  title: string;
  subtitle: string;
  records: GachaRecord[];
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
  const lang = metaLang(locale);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [busy, setBusy] = useState(false);
  const [logo, setLogo] = useState<HTMLImageElement>();
  const [loadedIcons, setLoadedIcons] = useState<Record<string, HTMLImageElement>>({});
  const [customBgImg, setCustomBgImg] = useState<HTMLImageElement>();

  // 1. UID visibility mode
  const [uidMode, setUidMode] = useState<UidMode>('masked');

  // 2. Candidate MVP Highlights (Highlights first, then other 5★ pulls so user always has choices)
  const mvpOptions = useMemo<MvpOption[]>(() => {
    const poolNameById = new Map(analysis.pools.map((p) => [p.rule.id, t(p.rule.nameKey)]));
    const rawHighlights = findHighlights(analysis.pools);
    const out: MvpOption[] = [];
    const seenKeys = new Set<string>();

    rawHighlights.forEach((h, idx) => {
      const poolName = poolNameById.get(h.poolId) ?? '';
      if (h.type === 'double-gold') {
        const names = h.records.map((r) => meta.displayName(r, lang)).join(' + ');
        const date = h.time.slice(0, 10);
        const badge = t('highlight.double');
        const key = `dg-${h.poolId}-${h.time}`;
        seenKeys.add(key);
        out.push({
          id: `hl-${idx}-${key}`,
          label: `[${badge}] ${names} (${date})`,
          badge,
          title: names,
          subtitle: `${poolName} · ${date}`,
          records: h.records.slice(0, 2),
        });
      } else {
        const name = meta.displayName(h.record, lang);
        const date = h.record.time.slice(0, 10);
        const badge = t('highlight.early', { n: h.pity });
        seenKeys.add(h.record.id);
        out.push({
          id: `hl-${idx}-${h.record.id}`,
          label: `[${badge}] ${name} (${date})`,
          badge,
          title: name,
          subtitle: `${poolName} · ${date}`,
          records: [h.record],
        });
      }
    });

    // Append other 5★ pulls sorted by lowest pity so user can showcase any favorite pull
    const extraPulls = analysis.pools
      .flatMap((p) => p.fiveStars.map((f) => ({ ...f, poolName: t(p.rule.nameKey) })))
      .filter((f) => !seenKeys.has(f.record.id))
      .sort((a, b) => a.pity - b.pity || (a.record.id < b.record.id ? 1 : -1))
      .slice(0, 15);

    extraPulls.forEach((f) => {
      const name = meta.displayName(f.record, lang);
      const date = f.record.time.slice(0, 10);
      const badge = t('highlight.early', { n: f.pity });
      out.push({
        id: `pull-${f.record.id}`,
        label: `[${badge}] ${name} (${date})`,
        badge,
        title: name,
        subtitle: `${f.poolName} · ${date}`,
        records: [f.record],
      });
    });

    return out;
  }, [analysis, meta, lang, locale]);

  // 3. Unique 5★ characters/weapons for background selection
  const bgCandidates = useMemo(() => {
    const map = new Map<string, { key: string; name: string; record: GachaRecord }>();
    const allFive = analysis.pools
      .flatMap((p) => p.fiveStars.map((f) => f.record))
      .sort((a, b) => (a.id < b.id ? 1 : -1));
    // Prioritize characters first, then weapons
    const sorted = [
      ...allFive.filter((r) => r.itemType === 'character'),
      ...allFive.filter((r) => r.itemType !== 'character'),
    ];
    for (const r of sorted) {
      const name = meta.displayName(r, lang);
      if (!map.has(name)) {
        map.set(name, { key: r.id, name, record: r });
      }
    }
    return [...map.values()];
  }, [analysis, meta, lang]);

  const [selectedMvpId, setSelectedMvpId] = useState<string>(() => mvpOptions[0]?.id ?? '');
  const [selectedBgKey, setSelectedBgKey] = useState<string>(() => bgCandidates[0]?.key ?? 'none');

  // Keep defaults valid when account/options change
  useEffect(() => {
    if (mvpOptions.length > 0 && !mvpOptions.some((m) => m.id === selectedMvpId)) {
      setSelectedMvpId(mvpOptions[0]!.id);
    }
  }, [mvpOptions, selectedMvpId]);

  useEffect(() => {
    if (selectedBgKey !== 'none' && selectedBgKey !== 'custom' && !bgCandidates.some((c) => c.key === selectedBgKey)) {
      setSelectedBgKey(bgCandidates[0]?.key ?? 'none');
    }
  }, [bgCandidates, selectedBgKey]);

  // 4. Customizable Element Toggles
  const [elements, setElements] = useState({
    showLogo: true,
    showBg: true,
    showTier: true,
    showMvp: mvpOptions.length > 0,
    showStatTotal: true,
    showStatFive: true,
    showStatAvg: true,
    showStatWin: true,
    showPools: true,
    showRecent: true,
    showFooter: true,
  });

  const toggleEl = (key: keyof typeof elements) => {
    setElements((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  // Load site logo
  useEffect(() => {
    const img = new Image();
    img.onload = () => setLogo(img);
    img.src = '/brand/logo-512.webp';
  }, []);

  // Load CORS-safe icons for background character, MVP records, and recent 5★ chips
  useEffect(() => {
    let cancelled = false;
    const recordsToLoad: GachaRecord[] = [];
    const bgCand = bgCandidates.find((c) => c.key === selectedBgKey);
    if (bgCand) recordsToLoad.push(bgCand.record);
    const mvpOpt = mvpOptions.find((m) => m.id === selectedMvpId);
    if (mvpOpt) recordsToLoad.push(...mvpOpt.records);
    const recentRecords = analysis.pools
      .flatMap((p) => p.fiveStars.map((f) => f.record))
      .sort((a, b) => (a.id < b.id ? 1 : -1))
      .slice(0, 10);
    recordsToLoad.push(...recentRecords);

    (async () => {
      const updates: Record<string, HTMLImageElement> = {};
      for (const r of recordsToLoad) {
        const rawUrl = meta.iconUrl(r.itemId, r.name || meta.displayName(r, lang));
        if (!rawUrl || loadedIcons[rawUrl]) continue;
        const hiUrl = hiResIconUrl(rawUrl);
        const img = (hiUrl !== rawUrl ? await loadCorsImage(hiUrl) : undefined) ?? (await loadCorsImage(rawUrl));
        if (img) updates[rawUrl] = img;
      }
      if (!cancelled && Object.keys(updates).length > 0) {
        setLoadedIcons((prev) => ({ ...prev, ...updates }));
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [selectedBgKey, selectedMvpId, bgCandidates, mvpOptions, analysis, meta, lang]);

  useEffect(() => {
    dialogRef.current?.showModal();
  }, []);

  // Upload custom background image handler
  const onUploadBg = (e: Event) => {
    const file = (e.currentTarget as HTMLInputElement).files?.[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      setCustomBgImg(img);
      setSelectedBgKey('custom');
      setElements((prev) => ({ ...prev, showBg: true }));
    };
    img.src = url;
  };

  // Draw canvas whenever any customization changes
  useEffect(() => {
    if (!canvasRef.current) return;
    const trials = analysis.pools.reduce((s, p) => s + p.wins + p.losses, 0);
    const wins = analysis.pools.reduce((s, p) => s + p.wins, 0);
    const iconFor = (r: GachaRecord) => {
      const u = meta.iconUrl(r.itemId, r.name || meta.displayName(r, lang));
      return u ? loadedIcons[u] : undefined;
    };

    // UID label based on user choice
    const uidLabel =
      uidMode === 'hidden'
        ? ''
        : uidMode === 'full'
          ? `UID ${account.uid}`
          : `UID ${maskUid(account.uid)}`;

    // Filtered stats based on user toggles
    const stats: Array<{ label: string; value: string }> = [];
    if (elements.showStatTotal) stats.push({ label: t('summary.totalPulls'), value: formatNumber(analysis.totalPulls) });
    if (elements.showStatFive) stats.push({ label: t('summary.fiveStars'), value: formatNumber(analysis.totalFiveStars) });
    if (elements.showStatAvg) {
      stats.push({ label: t('summary.avgPity'), value: luck.avgPity === null ? '—' : formatNumber(luck.avgPity, 1) });
    }
    if (elements.showStatWin) {
      stats.push({ label: t('summary.winRate'), value: trials ? formatPercent(wins / trials, 0) : '—' });
    }

    // MVP Highlight data
    const activeMvpOpt = mvpOptions.find((m) => m.id === selectedMvpId) ?? mvpOptions[0];
    const mvpData: ShareMvpData | undefined =
      elements.showMvp && activeMvpOpt
        ? {
            heading: t('share.mvpHeading'),
            badge: activeMvpOpt.badge,
            title: activeMvpOpt.title,
            subtitle: activeMvpOpt.subtitle,
            icons: activeMvpOpt.records
              .map((r) => iconFor(r))
              .filter((img): img is HTMLImageElement => !!img),
          }
        : undefined;

    // Background image & character info
    let bgImage: CanvasImageSource | undefined;
    let bgMode: 'character' | 'cover' = 'character';
    let bgCharName: string | undefined;

    if (elements.showBg) {
      if (selectedBgKey === 'custom' && customBgImg) {
        bgImage = customBgImg;
        bgMode = 'cover';
      } else if (selectedBgKey !== 'none') {
        const cand = bgCandidates.find((c) => c.key === selectedBgKey);
        if (cand) {
          bgImage = iconFor(cand.record);
          bgMode = 'character';
          bgCharName = cand.name;
        }
      }
    }

    const recent = elements.showRecent
      ? analysis.pools
          .flatMap((p) => p.fiveStars.map((f) => ({ ...f, pool: p })))
          .sort((a, b) => (a.record.id < b.record.id ? 1 : -1))
          .slice(0, 10)
          .map((f) => ({
            name: meta.displayName(f.record, lang),
            pity: f.pity,
            featured: f.featured,
            icon: iconFor(f.record),
          }))
      : [];

    const pools = elements.showPools
      ? analysis.pools
          .filter((p) => p.total > 0 && p.rule.kind !== 'beginner')
          .map((p) => ({ name: t(p.rule.nameKey), pity: p.pity, hardPity: p.rule.hardPity, status: shortStatus(p) }))
      : [];

    const data: ShareCardData = {
      title: t('app.name'),
      gameName: t(`game.${account.game}`),
      uidLabel,
      tier: luck.tier,
      tierCaption: `${t(`luck.tier.${luck.tier}`)} · ${t('luck.beat', { pct: formatPercent(luck.percentile, 0) })}`,
      showTier: elements.showTier,
      mvp: mvpData,
      stats,
      pools,
      recentHeading: t('share.recent'),
      recent,
      footer: `${config.siteUrl} · ${t('share.footer')}`,
      showFooter: elements.showFooter,
      logo,
      showLogo: elements.showLogo,
      bgImage,
      bgMode,
      bgCharName,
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
  }, [
    locale,
    lang,
    account,
    analysis,
    luck,
    meta,
    logo,
    loadedIcons,
    customBgImg,
    uidMode,
    elements,
    selectedMvpId,
    selectedBgKey,
    mvpOptions,
    bgCandidates,
  ]);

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

  const heroFocusMode =
    elements.showTier && elements.showMvp ? 'both' : elements.showMvp ? 'mvp' : 'tier';

  const setHeroFocus = (mode: 'tier' | 'mvp' | 'both') => {
    setElements((prev) => ({
      ...prev,
      showTier: mode === 'tier' || mode === 'both',
      showMvp: mode === 'mvp' || mode === 'both',
    }));
  };

  return (
    <dialog ref={dialogRef} class="dialog share-dialog" onClose={onClose}>
      <div class="share-dialog-header">
        <h2>{t('share.title')}</h2>
        <button type="button" class="button button-small" onClick={() => dialogRef.current?.close()}>
          {t('common.close')}
        </button>
      </div>

      <div class="share-studio">
        <div class="share-preview-pane">
          <canvas ref={canvasRef} class="share-preview" aria-label={t('share.previewAria')} />
        </div>

        <div class="share-controls-pane">
          <h3 class="share-section-heading">{t('share.customizeTitle')}</h3>

          {/* 1. UID Visibility Control */}
          <div class="share-control-group">
            <label class="share-control-label">{t('share.uidMode')}</label>
            <div class="segmented share-segmented">
              <button
                type="button"
                aria-pressed={uidMode === 'masked'}
                onClick={() => setUidMode('masked')}
              >
                {t('share.uidMasked')}
              </button>
              <button
                type="button"
                aria-pressed={uidMode === 'full'}
                onClick={() => setUidMode('full')}
              >
                {t('share.uidFull')}
              </button>
              <button
                type="button"
                aria-pressed={uidMode === 'hidden'}
                onClick={() => setUidMode('hidden')}
              >
                {t('share.uidHidden')}
              </button>
            </div>
          </div>

          {/* 2. Hero / MVP Spotlight Mode & Highlight Selector */}
          <div class="share-control-group">
            <label class="share-control-label">{t('share.mvpFocus')}</label>
            <div class="segmented share-segmented">
              <button
                type="button"
                aria-pressed={heroFocusMode === 'tier'}
                onClick={() => setHeroFocus('tier')}
              >
                {t('share.focusTier')}
              </button>
              <button
                type="button"
                aria-pressed={heroFocusMode === 'mvp'}
                onClick={() => setHeroFocus('mvp')}
                disabled={mvpOptions.length === 0}
              >
                {t('share.focusMvp')}
              </button>
              <button
                type="button"
                aria-pressed={heroFocusMode === 'both'}
                onClick={() => setHeroFocus('both')}
                disabled={mvpOptions.length === 0}
              >
                {t('share.focusBoth')}
              </button>
            </div>

            {elements.showMvp && mvpOptions.length > 0 && (
              <div class="share-subcontrol">
                <label class="muted small" htmlFor="share-mvp-select">
                  {t('share.mvpSelect')}
                </label>
                <select
                  id="share-mvp-select"
                  value={selectedMvpId}
                  onChange={(e) => setSelectedMvpId((e.currentTarget as HTMLSelectElement).value)}
                >
                  {mvpOptions.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {/* 3. Background Character / Custom Image Picker */}
          <div class="share-control-group">
            <label class="share-control-label">{t('share.bgChar')}</label>
            <div class="share-bg-strip" role="radiogroup" aria-label={t('share.bgChar')}>
              <button
                type="button"
                class="share-bg-pill"
                aria-checked={!elements.showBg || selectedBgKey === 'none'}
                onClick={() => {
                  setSelectedBgKey('none');
                  setElements((prev) => ({ ...prev, showBg: false }));
                }}
              >
                {t('share.bgNone')}
              </button>

              <button
                type="button"
                class="share-bg-pill"
                aria-checked={elements.showBg && selectedBgKey === 'custom'}
                onClick={() => fileInputRef.current?.click()}
              >
                + {t('share.bgUpload')}
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                style="display:none"
                onChange={onUploadBg}
              />

              {bgCandidates.map((c) => {
                const active = elements.showBg && selectedBgKey === c.key;
                return (
                  <button
                    key={c.key}
                    type="button"
                    class="share-bg-avatar-btn"
                    title={c.name}
                    aria-checked={active}
                    onClick={() => {
                      setSelectedBgKey(c.key);
                      setElements((prev) => ({ ...prev, showBg: true }));
                    }}
                  >
                    <ItemIcon record={c.record} meta={meta} name={c.name} size={34} />
                    <span class="share-bg-avatar-name">{c.name}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 4. Customizable Element Visibility Chips */}
          <div class="share-control-group">
            <label class="share-control-label">{t('share.elements')}</label>
            <div class="chips share-element-chips">
              {(
                [
                  ['showLogo', 'share.el.logo'],
                  ['showBg', 'share.el.bg'],
                  ['showTier', 'share.el.tier'],
                  ['showMvp', 'share.el.mvp'],
                  ['showStatTotal', 'share.el.statTotal'],
                  ['showStatFive', 'share.el.statFive'],
                  ['showStatAvg', 'share.el.statAvg'],
                  ['showStatWin', 'share.el.statWin'],
                  ['showPools', 'share.el.pools'],
                  ['showRecent', 'share.el.recent'],
                  ['showFooter', 'share.el.footer'],
                ] as const
              ).map(([key, labelKey]) => (
                <button
                  key={key}
                  type="button"
                  role="checkbox"
                  class="chip-btn share-chip-btn"
                  aria-checked={elements[key]}
                  onClick={() => toggleEl(key)}
                >
                  <span aria-hidden="true">{elements[key] ? '✓' : '+'}</span>
                  <span>{t(labelKey)}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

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
