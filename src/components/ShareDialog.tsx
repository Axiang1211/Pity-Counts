import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { config } from '../config';
import { findHighlights } from '../core/highlights';
import type { MetadataIndex, RosterEntry } from '../core/metadata';
import type { AccountAnalysis, PoolAnalysis } from '../core/pity';
import type { LuckResult } from '../core/probability';
import {
  canvasToBlob,
  copyImage,
  downloadBlob,
  drawShareCard,
  H,
  MAX_MVPS,
  maskUid,
  presetTheme,
  shareOrDownload,
  THEME_PRESETS,
  themeFromColor,
  W,
  type ArtOffset,
  type ShareCardData,
  type ShareTheme,
} from '../core/share';
import type { Account, GachaRecord } from '../core/types';
import { iconSources, isPlaceholderIcon } from '../core/wikiIcon';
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

async function loadAvatar(url: string): Promise<HTMLImageElement | undefined> {
  const large = url.replace(/\/scale-to-width-down\/\d+/, '/scale-to-width-down/256');
  for (const src of new Set([large, ...iconSources(url)])) {
    const img = await loadImage(src);
    if (img && !isPlaceholderIcon(img)) return img;
  }
  return undefined;
}

/** Fandom sends CORS headers but rejects requests that carry a Referer. */
function loadImage(url: string): Promise<HTMLImageElement | undefined> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.referrerPolicy = 'no-referrer';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(undefined);
    img.src = url;
  });
}

// ---------------------------------------------------------------------------------------------
// Preferences (per browser; the MVP choice is per account and not kept)

type UidMode = 'masked' | 'full' | 'hidden';
type ArtMode = 'none' | 'character' | 'upload';
type Strength = 'soft' | 'medium' | 'bold';
const STRENGTH: Record<Strength, number> = { soft: 0.45, medium: 0.75, bold: 1 };
const ZERO_OFFSET: ArtOffset = { x: 0, y: 0 };
const ART_STEP = 30; // pixels on the 1080 × 1920 card
const ART_MOVES = [
  { direction: 'up', arrow: '↑', dx: 0, dy: -1 },
  { direction: 'down', arrow: '↓', dx: 0, dy: 1 },
  { direction: 'left', arrow: '←', dx: -1, dy: 0 },
  { direction: 'right', arrow: '→', dx: 1, dy: 0 },
] as const;

const ELEMENTS = ['header', 'logo', 'tier', 'statTotal', 'statFive', 'statAvg', 'statWin', 'pools', 'recent'] as const;
type ElementKey = (typeof ELEMENTS)[number];

interface Prefs {
  theme: string;
  custom: string;
  art: ArtMode;
  artId: string | null;
  artOffsets: Record<string, ArtOffset>;
  strength: Strength;
  uid: UidMode;
  el: Record<ElementKey, boolean>;
}

const PREFS_KEY = 'pc.share.v2';
const DEFAULT_PREFS: Prefs = {
  theme: 'game',
  custom: '#1f3a5f',
  art: 'character',
  artId: null,
  artOffsets: {},
  strength: 'medium',
  uid: 'masked',
  el: { header: true, logo: true, tier: true, statTotal: true, statFive: true, statAvg: true, statWin: true, pools: true, recent: true },
};

function loadPrefs(): Prefs {
  try {
    const saved = JSON.parse(localStorage.getItem(PREFS_KEY) ?? 'null') as Partial<Prefs> | null;
    if (saved) return { ...DEFAULT_PREFS, ...saved, el: { ...DEFAULT_PREFS.el, ...saved.el } };
  } catch {
    /* private mode / blocked storage: defaults */
  }
  return DEFAULT_PREFS;
}

function savePrefs(p: Prefs): void {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(p));
  } catch {
    /* ignore */
  }
}

// ---------------------------------------------------------------------------------------------

interface MvpOption {
  id: string;
  badge: string;
  title: string;
  pool: string;
  date: string;
  pity?: number;
  records: GachaRecord[];
}

function useMvpOptions(analysis: AccountAnalysis, meta: MetadataIndex, lang: ReturnType<typeof metaLang>): MvpOption[] {
  return useMemo(() => {
    const poolName = new Map(analysis.pools.map((p) => [p.rule.id, t(p.rule.nameKey)]));
    const out: MvpOption[] = [];
    const seen = new Set<string>();
    for (const h of findHighlights(analysis.pools)) {
      if (h.type === 'double-gold') {
        out.push({
          id: `dg-${h.poolId}-${h.time}`,
          badge: t('highlight.double'),
          title: h.records.map((r) => meta.displayName(r, lang)).join(' + '),
          pool: poolName.get(h.poolId) ?? '',
          date: h.time.slice(0, 10),
          records: h.records.slice(0, 2),
        });
      } else {
        seen.add(h.record.id);
        out.push({
          id: `p-${h.record.id}`,
          badge: t('highlight.early', { n: h.pity }),
          title: meta.displayName(h.record, lang),
          pool: poolName.get(h.poolId) ?? '',
          date: h.record.time.slice(0, 10),
          pity: h.pity,
          records: [h.record],
        });
      }
    }
    // Any other 5★ can be a highlight too, luckiest first.
    analysis.pools
      .flatMap((p) => p.fiveStars.map((f) => ({ f, pool: poolName.get(p.rule.id) ?? '' })))
      .filter(({ f }) => !seen.has(f.record.id))
      .sort((a, b) => a.f.pity - b.f.pity || (a.f.record.time < b.f.record.time ? 1 : -1))
      .slice(0, 30)
      .forEach(({ f, pool }) =>
        out.push({
          id: `p-${f.record.id}`,
          badge: t('share.pityBadge', { n: f.pity }),
          title: meta.displayName(f.record, lang),
          pool,
          date: f.record.time.slice(0, 10),
          pity: f.pity,
          records: [f.record],
        }),
      );
    return out;
  }, [analysis, meta, lang]);
}

// ---------------------------------------------------------------------------------------------

function RosterAvatar({ entry }: { entry: RosterEntry }) {
  const [attempt, setAttempt] = useState(0);
  const src = iconSources(entry.icon, entry.art)[attempt];
  if (!src) return <span class="roster-fallback">{entry.name.slice(0, 1)}</span>;
  const retry = () => setAttempt(attempt + 1);
  return (
    <img
      key={src}
      referrerpolicy="no-referrer"
      crossOrigin="anonymous"
      src={src}
      width="44"
      height="44"
      alt=""
      loading="lazy"
      decoding="async"
      onError={retry}
      onLoad={(e) => {
        if (isPlaceholderIcon(e.currentTarget)) retry();
      }}
    />
  );
}

/** Background character picker: the game's whole roster, grouped by rarity, searchable. */
function RosterPicker({ roster, value, onPick }: { roster: RosterEntry[]; value: string | null; onPick: (id: string) => void }) {
  const [query, setQuery] = useState('');
  const [rank, setRank] = useState<0 | 4 | 5>(0);
  const q = query.trim().toLowerCase();
  const list = roster.filter((r) => (!rank || r.rank === rank) && (!q || r.name.toLowerCase().includes(q)));
  const groups = ([5, 4] as const).map((n) => ({ n, items: list.filter((r) => r.rank === n) })).filter((g) => g.items.length);
  return (
    <div class="roster">
      <div class="roster-tools">
        <input type="search" class="roster-search" placeholder={t('share.art.search')} value={query} onInput={(e) => setQuery((e.target as HTMLInputElement).value)} />
        <div class="segmented share-segmented" role="group" aria-label={t('share.art.rarity')}>
          {([0, 5, 4] as const).map((n) => (
            <button key={n} type="button" aria-pressed={rank === n} onClick={() => setRank(n)}>
              {n ? `${n}★` : t('share.art.all')}
            </button>
          ))}
        </div>
      </div>
      <div class="roster-scroll" role="listbox" aria-label={t('share.art.pick')}>
        {groups.map((g) => (
          <div key={g.n} role="group" aria-label={`${g.n}★`}>
            <div class="roster-group-title">{g.n}★</div>
            <div class="roster-grid">
              {g.items.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  role="option"
                  aria-selected={value === r.id}
                  class={`roster-item r${r.rank}`}
                  title={r.name}
                  onClick={() => onPick(r.id)}
                >
                  <RosterAvatar key={r.icon} entry={r} />
                  <span class="roster-name">{r.name}</span>
                </button>
              ))}
            </div>
          </div>
        ))}
        {!groups.length && <p class="muted small">{t('share.art.none')}</p>}
      </div>
    </div>
  );
}

/** Highlight multi-select: removable tags, a counter with the limit, and clear-all. */
function MvpPicker({ options, selected, onChange, meta, lang }: { options: MvpOption[]; selected: string[]; onChange: (ids: string[]) => void; meta: MetadataIndex; lang: ReturnType<typeof metaLang> }) {
  const byId = new Map(options.map((o) => [o.id, o]));
  const toggle = (id: string) => {
    if (selected.includes(id)) onChange(selected.filter((x) => x !== id));
    else if (selected.length < MAX_MVPS) onChange([...selected, id]);
    else toast('info', t('share.mvp.limit', { n: MAX_MVPS }));
  };
  if (!options.length) return <p class="muted small">{t('share.mvp.empty')}</p>;
  return (
    <div class="mvp-picker">
      <div class="mvp-tags" aria-live="polite">
        {selected.map((id) => {
          const o = byId.get(id);
          if (!o) return null;
          return (
            <span key={id} class="mvp-tag">
              {o.title}
              <button type="button" aria-label={t('share.mvp.remove', { name: o.title })} onClick={() => toggle(id)}>
                ×
              </button>
            </span>
          );
        })}
      </div>
      <div class="mvp-meta small">
        <span class="muted">{t('share.mvp.count', { n: selected.length, max: MAX_MVPS })}</span>
        {selected.length > 0 && (
          <button type="button" class="link-button small" onClick={() => onChange([])}>
            {t('share.mvp.clear')}
          </button>
        )}
      </div>
      <ul class="mvp-options" role="listbox" aria-multiselectable="true" aria-label={t('share.mvp.title')}>
        {options.map((o) => {
          const on = selected.includes(o.id);
          return (
            <li key={o.id} role="option" aria-selected={on}>
              <button type="button" class={`mvp-option ${on ? 'is-selected' : ''}`} onClick={() => toggle(o.id)}>
                <span class="mvp-check" aria-hidden="true">
                  ✓
                </span>
                <ItemIcon record={o.records[0]!} meta={meta} name={meta.displayName(o.records[0]!, lang)} size={30} />
                <span class="mvp-option-text">
                  <b>{o.title}</b>
                  <span class="muted">
                    {o.pool} · {o.date}
                  </span>
                </span>
                <span class="tag tag-won">{o.badge}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------

export function ShareDialog(props: { account: Account; analysis: AccountAnalysis; luck: LuckResult; meta: MetadataIndex; onClose: () => void }) {
  const { account, analysis, luck, meta, onClose } = props;
  const locale = useLocale();
  const lang = metaLang(locale);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const tiltRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const actionRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const [prefs, setPrefsState] = useState<Prefs>(loadPrefs);
  const setPrefs = (patch: Partial<Prefs>) =>
    setPrefsState((p) => {
      const next = { ...p, ...patch };
      savePrefs(next);
      return next;
    });

  const roster = useMemo(() => meta.roster(lang), [meta, lang]);
  const mvpOptions = useMvpOptions(analysis, meta, lang);
  const [mvpIds, setMvpIds] = useState<string[]>(() => (mvpOptions[0] ? [mvpOptions[0].id] : []));

  // Default art: the player's newest 5★ character that has art, else the newest in the roster.
  const defaultArtId = useMemo(() => {
    const newest = analysis.pools
      .flatMap((p) => p.fiveStars.map((f) => f.record))
      .sort((a, b) => (a.time < b.time ? 1 : -1))
      .map((r) => meta.resolveItemId(r))
      .find((id) => !!meta.artUrl(id));
    return newest ?? roster[0]?.id ?? null;
  }, [analysis, meta, roster]);
  const artId = prefs.artId && meta.artUrl(prefs.artId) ? prefs.artId : defaultArtId;

  const [logo, setLogo] = useState<HTMLImageElement>();
  const [art, setArt] = useState<{ id: string; img: HTMLImageElement }>();
  const [artLoading, setArtLoading] = useState(false);
  const [upload, setUpload] = useState<{ img: HTMLImageElement; offset: ArtOffset }>();
  const [icons, setIcons] = useState<Record<string, HTMLImageElement>>({});
  const [busy, setBusy] = useState(false);
  const [menu, setMenu] = useState(false);

  useLayoutEffect(() => {
    if (menu) menuRef.current?.querySelector('button')?.focus({ preventScroll: true });
  }, [menu]);

  const dismissOutsideMenu = (e: Event) => {
    if (!menu || !(e.target instanceof Node)) return;
    if (!actionRef.current?.contains(e.target) && !menuRef.current?.contains(e.target)) setMenu(false);
  };

  const navigateMenu = (e: KeyboardEvent) => {
    const items = menuRef.current?.querySelectorAll('button');
    if (!items?.length) return;
    const index = Array.from(items).findIndex((item) => item === document.activeElement);
    const next = {
      ArrowDown: (index + 1) % items.length,
      ArrowUp: (index + items.length - 1) % items.length,
      Home: 0,
      End: items.length - 1,
    }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    items[next]?.focus({ preventScroll: true });
  };

  const artImage = prefs.art === 'upload' ? upload?.img : prefs.art === 'character' && art?.id === artId ? art.img : undefined;
  const artKey = `${account.game}:${artId}`;
  const offset = (prefs.art === 'upload' ? upload?.offset : prefs.artOffsets[artKey]) ?? ZERO_OFFSET;
  const moveArt = (next: ArtOffset) => {
    if (prefs.art === 'upload' && upload) setUpload({ ...upload, offset: next });
    else setPrefs({ artOffsets: { ...prefs.artOffsets, [artKey]: next } });
  };

  useEffect(() => {
    dialogRef.current?.showModal();
    void loadImage('/brand/logo-256.webp').then((img) => img && setLogo(img));
  }, []);

  // Full-body art for the chosen character.
  useEffect(() => {
    if (prefs.art !== 'character' || !artId || art?.id === artId) return;
    const url = meta.artUrl(artId);
    if (!url) return;
    let cancelled = false;
    setArtLoading(true);
    void loadImage(url).then((img) => {
      if (cancelled) return;
      setArtLoading(false);
      if (img) setArt({ id: artId, img });
      else toast('error', t('share.art.failed'));
    });
    return () => {
      cancelled = true;
    };
  }, [prefs.art, artId, meta]);

  // Avatars for the chosen highlights and the recent 5★ chips.
  const recentRecords = useMemo(
    () =>
      analysis.pools
        .flatMap((p) => p.fiveStars)
        .sort((a, b) => (a.record.time < b.record.time ? 1 : a.record.time > b.record.time ? -1 : 0))
        .slice(0, 10),
    [analysis],
  );
  useEffect(() => {
    const wanted = [...mvpIds.flatMap((id) => mvpOptions.find((o) => o.id === id)?.records ?? []), ...recentRecords.map((f) => f.record)];
    const urls = [...new Set(wanted.map((r) => meta.iconUrl(r.itemId, r.name)).filter((u): u is string => !!u))].filter((u) => !icons[u]);
    if (!urls.length) return;
    let cancelled = false;
    void Promise.all(urls.map(async (u) => [u, await loadAvatar(u)] as const)).then((pairs) => {
      if (cancelled) return;
      const got = Object.fromEntries(pairs.filter((p): p is readonly [string, HTMLImageElement] => !!p[1]));
      if (Object.keys(got).length) setIcons((prev) => ({ ...prev, ...got }));
    });
    return () => {
      cancelled = true;
    };
  }, [mvpIds, mvpOptions, recentRecords, meta]);

  const theme: ShareTheme = useMemo(() => {
    const gameAccent = cssVar('--share-accent') || '#e8c26a';
    if (prefs.theme === 'custom') return themeFromColor(prefs.custom, gameAccent);
    const preset = THEME_PRESETS.find((p) => p.id === prefs.theme);
    if (preset) return presetTheme(preset);
    return presetTheme({ from: cssVar('--share-from') || '#101626', to: cssVar('--share-to') || '#26304a', accent: gameAccent });
  }, [prefs.theme, prefs.custom, account.game]);

  // Redraw on every change.
  useEffect(() => {
    if (!canvasRef.current) return;
    const iconFor = (r: GachaRecord) => {
      const u = meta.iconUrl(r.itemId, r.name);
      return u ? icons[u] : undefined;
    };
    const trials = analysis.pools.reduce((s, p) => s + p.wins + p.losses, 0);
    const wins = analysis.pools.reduce((s, p) => s + p.wins, 0);
    const el = prefs.el;
    const stats: ShareCardData['stats'] = [];
    if (el.statTotal) stats.push({ label: t('summary.totalPulls'), value: formatNumber(analysis.totalPulls) });
    if (el.statFive) stats.push({ label: t('summary.fiveStars'), value: formatNumber(analysis.totalFiveStars) });
    if (el.statAvg) stats.push({ label: t('summary.avgPity'), value: luck.avgPity === null ? '—' : formatNumber(luck.avgPity, 1) });
    if (el.statWin) stats.push({ label: t('summary.winRate'), value: trials ? formatPercent(wins / trials, 0) : '—' });

    const data: ShareCardData = {
      brand: t('app.name'),
      gameName: t(`game.${account.game}`),
      showHeader: el.header,
      uidLabel: prefs.uid === 'hidden' ? '' : `UID ${prefs.uid === 'full' ? account.uid : maskUid(account.uid)}`,
      tier: el.tier
        ? { letter: luck.tier, name: t(`luck.tier.${luck.tier}`), detail: t('luck.beat', { pct: formatPercent(luck.percentile, 0) }) }
        : undefined,
      mvpHeading: t('share.mvp.heading'),
      mvps: mvpIds
        .map((id) => mvpOptions.find((o) => o.id === id))
        .filter((o): o is MvpOption => !!o)
        .map((o) => ({
          badge: o.badge,
          title: o.title,
          pool: o.pool,
          date: o.date,
          pityLabel: o.pity === undefined ? undefined : t('share.pityLabel', { n: o.pity }),
          icons: o.records.map(iconFor).filter((i): i is HTMLImageElement => !!i),
        })),
      stats,
      pools: el.pools
        ? analysis.pools
            .filter((p) => p.total > 0 && p.rule.kind !== 'beginner')
            .map((p) => ({ name: t(p.rule.nameKey), pity: p.pity, hardPity: p.rule.hardPity, status: shortStatus(p) }))
        : [],
      recentHeading: t('share.recent'),
      recent: el.recent
        ? recentRecords.map((f) => ({ name: meta.displayName(f.record, lang), pity: f.pity, featured: f.featured, icon: iconFor(f.record) }))
        : [],
      watermark: `${config.siteUrl} · ${t('share.footer')}`,
      logo: el.logo ? logo : undefined,
      art: artImage ? { image: artImage, mode: prefs.art === 'upload' ? 'cover' : 'character', strength: STRENGTH[prefs.strength], offset } : undefined,
      theme,
    };
    drawShareCard(canvasRef.current, data);
  }, [locale, lang, account, analysis, luck, meta, logo, icons, artImage, offset, prefs, mvpIds, mvpOptions, recentRecords, theme]);

  // Press Tilt on the preview: lean toward the finger, glow gathers under it, spring back.
  const onTilt = (e: PointerEvent) => {
    const el = tiltRef.current;
    if (!el || !(e.buttons & 1) || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const r = el.getBoundingClientRect();
    const x = e.clientX - r.left;
    const y = e.clientY - r.top;
    el.style.transform = `perspective(900px) rotateX(${((0.5 - y / r.height) * 10).toFixed(2)}deg) rotateY(${((x / r.width - 0.5) * 10).toFixed(2)}deg) scale(0.98)`;
    el.style.setProperty('--glow-x', `${x}px`);
    el.style.setProperty('--glow-y', `${y}px`);
    el.classList.add('is-pressed');
  };
  const endTilt = () => {
    const el = tiltRef.current;
    if (!el) return;
    el.style.transform = '';
    el.classList.remove('is-pressed');
  };

  const onUpload = (e: Event) => {
    const file = (e.currentTarget as HTMLInputElement).files?.[0];
    if (!file) return;
    const img = new Image();
    img.onload = () => {
      setUpload({ img, offset: ZERO_OFFSET });
      setPrefs({ art: 'upload' });
    };
    img.src = URL.createObjectURL(file);
  };

  const withBlob = async (fn: (blob: Blob) => Promise<void>) => {
    if (!canvasRef.current) return;
    setBusy(true);
    setMenu(false);
    try {
      await fn(await canvasToBlob(canvasRef.current));
    } catch {
      toast('error', t('share.failed'));
    } finally {
      setBusy(false);
    }
  };
  const filename = `pity-counts-${account.game}.png`;
  const share = () =>
    withBlob(async (blob) => {
      if ((await shareOrDownload(blob, filename, t('share.text'))) === 'downloaded') toast('success', t('share.downloaded'));
    });
  const download = () =>
    withBlob(async (blob) => {
      downloadBlob(blob, filename);
      toast('success', t('share.downloaded'));
    });
  const copy = () =>
    withBlob(async (blob) => {
      const ok = await copyImage(blob);
      toast(ok ? 'success' : 'error', t(ok ? 'share.copied' : 'share.copyFailed'));
    });

  const toggleEl = (k: ElementKey) => setPrefs({ el: { ...prefs.el, [k]: !prefs.el[k] } });
  const gameSwatch = `linear-gradient(135deg, ${cssVar('--share-from') || '#101626'}, ${cssVar('--share-to') || '#26304a'})`;

  return (
    <dialog
      ref={dialogRef}
      class="dialog share-dialog"
      onClose={onClose}
      onPointerDown={dismissOutsideMenu}
      onFocusIn={dismissOutsideMenu}
      onCancel={(e) => {
        if (!menu) return;
        e.preventDefault();
        setMenu(false);
        actionRef.current?.focus({ preventScroll: true });
      }}
    >
      <div class="share-dialog-header">
        <h2>{t('share.title')}</h2>
        <button type="button" class="icon-button" aria-label={t('common.close')} onClick={() => dialogRef.current?.close()}>
          ✕
        </button>
      </div>

      <div class="share-studio">
        <div class="share-preview-pane">
          <div ref={tiltRef} class="share-tilt" onPointerDown={onTilt} onPointerMove={onTilt} onPointerUp={endTilt} onPointerLeave={endTilt} onPointerCancel={endTilt}>
            <canvas ref={canvasRef} class="share-preview" aria-label={t('share.previewAria')} />
            <span class="share-tilt-glow" aria-hidden="true" />
          </div>
          {artLoading && <p class="muted small share-loading">{t('share.art.loading')}</p>}
        </div>

        <div class="share-controls-pane">
          {/* Colour */}
          <section class="share-section">
            <h3>{t('share.sec.theme')}</h3>
            <div class="swatches" role="radiogroup" aria-label={t('share.sec.theme')}>
              <button type="button" role="radio" aria-checked={prefs.theme === 'game'} class="swatch-btn" onClick={() => setPrefs({ theme: 'game' })}>
                <span class="swatch-dot" style={{ background: gameSwatch }} />
                <span class="check-icon" aria-hidden="true">
                  ✓
                </span>
                {t('share.theme.game')}
              </button>
              {THEME_PRESETS.map((p) => (
                <button key={p.id} type="button" role="radio" aria-checked={prefs.theme === p.id} class="swatch-btn" onClick={() => setPrefs({ theme: p.id })}>
                  <span class="swatch-dot" style={{ background: `linear-gradient(135deg, ${p.from}, ${p.to})`, boxShadow: `inset 0 0 0 3px ${p.accent}` }} />
                  <span class="check-icon" aria-hidden="true">
                    ✓
                  </span>
                  {t(p.nameKey)}
                </button>
              ))}
              <label class={`swatch-btn swatch-custom ${prefs.theme === 'custom' ? 'is-on' : ''}`}>
                <input
                  type="color"
                  value={prefs.custom}
                  aria-label={t('share.theme.custom')}
                  onInput={(e) => setPrefs({ theme: 'custom', custom: (e.target as HTMLInputElement).value })}
                  onClick={() => setPrefs({ theme: 'custom' })}
                />
                <span class="check-icon" aria-hidden="true">
                  ✓
                </span>
                {t('share.theme.custom')}
              </label>
            </div>
          </section>

          {/* Background art */}
          <section class="share-section">
            <h3>{t('share.sec.art')}</h3>
            <div class="segmented share-segmented" role="group" aria-label={t('share.sec.art')}>
              <button type="button" aria-pressed={prefs.art === 'none'} onClick={() => setPrefs({ art: 'none' })}>
                {t('share.art.off')}
              </button>
              <button type="button" aria-pressed={prefs.art === 'character'} onClick={() => setPrefs({ art: 'character' })} disabled={!roster.length}>
                {t('share.art.character')}
              </button>
              <button type="button" aria-pressed={prefs.art === 'upload'} onClick={() => (upload ? setPrefs({ art: 'upload' }) : fileRef.current?.click())}>
                {t('share.art.upload')}
              </button>
            </div>
            <input ref={fileRef} type="file" accept="image/*" hidden onChange={onUpload} />
            {prefs.art !== 'none' && (
              <div class="share-row">
                <span class="muted small">{t('share.art.strength')}</span>
                <div class="segmented share-segmented" role="group" aria-label={t('share.art.strength')}>
                  {(['soft', 'medium', 'bold'] as const).map((s) => (
                    <button key={s} type="button" aria-pressed={prefs.strength === s} onClick={() => setPrefs({ strength: s })}>
                      {t(`share.art.${s}`)}
                    </button>
                  ))}
                </div>
                {prefs.art === 'upload' && (
                  <button type="button" class="link-button small" onClick={() => fileRef.current?.click()}>
                    {t('share.art.replace')}
                  </button>
                )}
                <div class="share-row">
                  <span class="muted small">{t('share.art.position')}</span>
                  <div class="segmented share-segmented art-position" role="group" aria-label={t('share.art.position')}>
                    {ART_MOVES.map(({ direction, arrow, dx, dy }) => {
                      const x = offset.x + dx * ART_STEP;
                      const y = offset.y + dy * ART_STEP;
                      const label = t(`share.art.${direction}`);
                      return (
                        <button
                          key={direction}
                          type="button"
                          aria-label={label}
                          title={label}
                          disabled={!artImage || Math.abs(x) > W / 2 || Math.abs(y) > H / 2}
                          onClick={() => moveArt({ x, y })}
                        >
                          {arrow}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
            {prefs.art === 'character' && <RosterPicker roster={roster} value={artId} onPick={(id) => setPrefs({ artId: id })} />}
          </section>

          {/* Highlights */}
          <section class="share-section">
            <h3>{t('share.mvp.title')}</h3>
            <p class="muted small">{t('share.mvp.hint')}</p>
            <MvpPicker options={mvpOptions} selected={mvpIds} onChange={setMvpIds} meta={meta} lang={lang} />
          </section>

          {/* Elements */}
          <section class="share-section">
            <h3>{t('share.sec.elements')}</h3>
            <div class="chips share-element-chips">
              {ELEMENTS.map((k) => (
                <button
                  key={k}
                  type="button"
                  role="checkbox"
                  aria-checked={prefs.el[k]}
                  class={`chip-btn filter-chip ${prefs.el[k] ? 'is-selected' : ''}`}
                  onClick={() => toggleEl(k)}
                >
                  <span class="check-icon" aria-hidden="true">
                    ✓
                  </span>
                  {t(`share.el.${k}`)}
                </button>
              ))}
              <span class="chip-btn chip-locked" title={t('share.el.watermarkHint')}>
                🔒 {t('share.el.watermark')}
              </span>
            </div>
            <div class="share-row">
              <span class="muted small">{t('share.uidMode')}</span>
              <div class="segmented share-segmented" role="group" aria-label={t('share.uidMode')}>
                {(['masked', 'full', 'hidden'] as const).map((m) => (
                  <button key={m} type="button" aria-pressed={prefs.uid === m} onClick={() => setPrefs({ uid: m })}>
                    {t(`share.uid.${m}`)}
                  </button>
                ))}
              </div>
            </div>
          </section>
        </div>
      </div>

      <div class="dialog-actions">
        <div class="share-actions">
          <button
            ref={actionRef}
            type="button"
            class="button button-primary"
            aria-haspopup="menu"
            aria-expanded={menu}
            aria-controls={menu ? 'share-menu' : undefined}
            onClick={() => setMenu(!menu)}
            disabled={busy}
          >
            {t('share.action')}
            <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16">
              <path d="m4 6 4 4 4-4" />
            </svg>
          </button>
          {menu && (
            <div ref={menuRef} id="share-menu" class="share-menu" role="menu" aria-label={t('share.more')} onKeyDown={navigateMenu}>
              <button type="button" role="menuitem" tabIndex={-1} onClick={() => void share()}>
                <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24">
                  <path d="M12 15V3m-4 4 4-4 4 4M6 10H4v11h16V10h-2" />
                </svg>
                {t('share.image')}
              </button>
              <button type="button" role="menuitem" tabIndex={-1} onClick={() => void download()}>
                <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24">
                  <path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5" />
                </svg>
                {t('share.download')}
              </button>
              <button type="button" role="menuitem" tabIndex={-1} onClick={() => void copy()}>
                <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24">
                  <rect x="8" y="8" width="13" height="13" rx="2" />
                  <path d="M16 5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2" />
                </svg>
                {t('share.copy')}
              </button>
            </div>
          )}
        </div>
      </div>
    </dialog>
  );
}
