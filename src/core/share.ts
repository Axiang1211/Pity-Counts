/**
 * Renders a 1080×1920 (9:16, Instagram / Threads story size) summary card on a canvas.
 * Pure drawing — all text arrives already translated; layout maths is exported for tests.
 */
export const W = 1080;
export const H = 1920;
/** One left/right safe rail for every element (optical alignment). */
const PAD = 72;
const FONT = '"Noto Sans TC", "Noto Sans SC", "PingFang TC", "Microsoft JhengHei", system-ui, sans-serif';

// ---------------------------------------------------------------------------------------------
// Themes

export interface ShareTheme {
  /** Background gradient, top-left → bottom-right. */
  from: string;
  to: string;
  accent: string;
  /** Text on the accent colour. */
  accentInk: string;
  text: string;
  muted: string;
  /** Card fill and hairline. */
  card: string;
  cardStroke: string;
  /** "r, g, b" of the scrim laid over the character art so text stays readable. */
  scrim: string;
}

type Rgb = [number, number, number];

export function parseHex(hex: string): Rgb | undefined {
  const m = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return undefined;
  const h = m[1]!.length === 3 ? [...m[1]!].map((c) => c + c).join('') : m[1]!;
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as Rgb;
}

const toHex = (c: Rgb) => `#${c.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('')}`;
const mix = (a: Rgb, b: Rgb, t: number): Rgb => [0, 1, 2].map((i) => a[i]! + (b[i]! - a[i]!) * t) as Rgb;

/** WCAG relative luminance. */
export function luminance([r, g, b]: Rgb): number {
  const ch = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * ch(r) + 0.7152 * ch(g) + 0.0722 * ch(b);
}

export function contrast(a: Rgb, b: Rgb): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

const INK_DARK: Rgb = [35, 31, 28];
const WHITE: Rgb = [255, 255, 255];

function inkFor(bg: Rgb): string {
  return contrast(bg, WHITE) >= contrast(bg, INK_DARK) ? '#ffffff' : toHex(INK_DARK);
}

function darkSurface(base: Rgb, accent: string): Omit<ShareTheme, 'from' | 'to'> {
  const acc = parseHex(accent) ?? [229, 169, 60];
  return {
    accent,
    accentInk: inkFor(acc),
    text: '#ffffff',
    muted: 'rgba(255,255,255,0.72)',
    card: `rgba(${mix(base, [0, 0, 0], 0.35).map(Math.round).join(',')},0.58)`,
    cardStroke: 'rgba(255,255,255,0.14)',
    scrim: base.map(Math.round).join(','),
  };
}

function lightSurface(base: Rgb, accent: string): Omit<ShareTheme, 'from' | 'to'> {
  const acc = parseHex(accent) ?? [184, 59, 42];
  return {
    accent,
    accentInk: inkFor(acc),
    text: toHex(INK_DARK),
    muted: 'rgba(35,31,28,0.64)',
    card: 'rgba(255,255,255,0.68)',
    cardStroke: 'rgba(35,31,28,0.10)',
    scrim: base.map(Math.round).join(','),
  };
}

/** Builds a full theme from one background colour; dark or light text follows its luminance. */
export function themeFromColor(hex: string, preferredAccent?: string): ShareTheme {
  const base = parseHex(hex) ?? [16, 22, 38];
  const light = luminance(base) > 0.35;
  const to = toHex(light ? mix(base, WHITE, 0.45) : mix(base, [0, 0, 0], 0.45));
  // Keep the preferred (game) accent when it stands out from the background, else use ink.
  const pref = preferredAccent ? parseHex(preferredAccent) : undefined;
  const accent = pref && contrast(pref, base) >= 3 ? toHex(pref) : light ? '#b83b2a' : '#e5a93c';
  const surface = light ? lightSurface(base, accent) : darkSurface(base, accent);
  return { from: toHex(base), to, ...surface };
}

export interface ThemePreset {
  id: string;
  /** i18n key of the theme name. */
  nameKey: string;
  from: string;
  to: string;
  accent: string;
  light?: boolean;
}

/** Palettes from the Vibe UI token sets (sand, bento, frosted glass) plus a few night skies. */
export const THEME_PRESETS: ThemePreset[] = [
  { id: 'midnight', nameKey: 'share.theme.midnight', from: '#0d0f1a', to: '#2a2c52', accent: '#e5a93c' },
  { id: 'bento', nameKey: 'share.theme.bento', from: '#18181b', to: '#2c2c31', accent: '#e05a47' },
  { id: 'forest', nameKey: 'share.theme.forest', from: '#0c201c', to: '#1f4d42', accent: '#7ce8c8' },
  { id: 'sakura', nameKey: 'share.theme.sakura', from: '#2a1223', to: '#6d2c56', accent: '#ffb3d1' },
  { id: 'sand', nameKey: 'share.theme.sand', from: '#ede8dd', to: '#faf8f3', accent: '#b83b2a', light: true },
  { id: 'glass', nameKey: 'share.theme.glass', from: '#fad0c4', to: '#c2e9fb', accent: '#e85d3f', light: true },
];

export function presetTheme(p: Pick<ThemePreset, 'from' | 'to' | 'accent' | 'light'>): ShareTheme {
  const base = parseHex(p.from) ?? [16, 22, 38];
  const surface = p.light ? lightSurface(base, p.accent) : darkSurface(base, p.accent);
  return { from: p.from, to: p.to, ...surface };
}

// ---------------------------------------------------------------------------------------------
// Card data

export interface ShareMvp {
  /** Short tag such as "雙黃" or "8 抽出金". */
  badge: string;
  /** Item name(s), e.g. "七七 + 桑多涅". */
  title: string;
  pool: string;
  date: string;
  /** e.g. "第 8 抽" — shown only while there is room for it. */
  pityLabel?: string;
  icons: CanvasImageSource[];
}

export interface ArtOffset {
  x: number;
  y: number;
}

export interface ShareCardData {
  brand: string;
  gameName: string;
  showHeader: boolean;
  /** Empty string hides the UID line. */
  uidLabel: string;
  tier?: { letter: string; name: string; detail: string };
  mvpHeading: string;
  mvps: ShareMvp[];
  stats: Array<{ label: string; value: string }>;
  pools: Array<{ name: string; pity: number; hardPity: number; status: string }>;
  recentHeading: string;
  recent: Array<{ name: string; pity: number; featured?: boolean; icon?: CanvasImageSource }>;
  /** Site address — always drawn, not user-editable. */
  watermark: string;
  logo?: CanvasImageSource;
  art?: { image: CanvasImageSource; mode: 'character' | 'cover'; strength: number; offset?: ArtOffset };
  theme: ShareTheme;
}

// ---------------------------------------------------------------------------------------------
// Layout maths

function size(img: CanvasImageSource): { w: number; h: number } {
  const i = img as HTMLImageElement;
  return { w: i.naturalWidth || i.width || W, h: i.naturalHeight || i.height || H };
}

/**
 * Character art: anchored to the bottom-right corner and scaled to cover the box that reaches
 * three quarters of the way to the top-left corner (x ≥ W/4, y ≥ H/4), centred within it.
 */
export function artRect(iw: number, ih: number): { x: number; y: number; w: number; h: number } {
  const boxX = W / 4;
  const boxY = H / 4;
  const bw = W - boxX;
  const bh = H - boxY;
  const scale = Math.max(bw / iw, bh / ih);
  const w = iw * scale;
  const h = ih * scale;
  return { x: boxX + (bw - w) / 2, y: H - h, w, h };
}

export interface MvpLayout {
  columns: number;
  cardH: number;
  iconR: number;
  titlePx: number;
  /** Which secondary lines fit: more highlights → less text each. */
  showPool: boolean;
  showDate: boolean;
  showPity: boolean;
  /** Icon beside the text (wide cards) or above it (narrow cards). */
  iconSide: boolean;
}

/** Card size and information density shrink as the player picks more highlights. */
export function mvpLayout(n: number): MvpLayout {
  if (n <= 1) return { columns: 1, cardH: 340, iconR: 92, titlePx: 62, showPool: true, showDate: true, showPity: true, iconSide: true };
  if (n === 2) return { columns: 2, cardH: 360, iconR: 66, titlePx: 42, showPool: true, showDate: true, showPity: true, iconSide: false };
  if (n === 3) return { columns: 3, cardH: 286, iconR: 54, titlePx: 32, showPool: false, showDate: true, showPity: false, iconSide: false };
  if (n === 4) return { columns: 2, cardH: 160, iconR: 46, titlePx: 32, showPool: false, showDate: true, showPity: false, iconSide: true };
  return { columns: 3, cardH: 218, iconR: 42, titlePx: 26, showPool: false, showDate: false, showPity: false, iconSide: false };
}

export const MAX_MVPS = 6;

// ---------------------------------------------------------------------------------------------
// Drawing helpers

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function fitText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (maxWidth <= 0) return '';
  if (ctx.measureText(text).width <= maxWidth) return text;
  let s = text;
  while (s.length > 1 && ctx.measureText(`${s}…`).width > maxWidth) s = s.slice(0, -1);
  return `${s}…`;
}

function card(ctx: CanvasRenderingContext2D, t: ShareTheme, x: number, y: number, w: number, h: number, r = 32, stroke = t.cardStroke) {
  roundRect(ctx, x, y, w, h, r);
  ctx.fillStyle = t.card;
  ctx.fill();
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 2;
  ctx.stroke();
}

function circleImage(ctx: CanvasRenderingContext2D, img: CanvasImageSource, cx: number, cy: number, r: number, ring?: string) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.closePath();
  ctx.fillStyle = 'rgba(255,255,255,0.12)';
  ctx.fill();
  ctx.clip();
  ctx.drawImage(img, cx - r, cy - r, r * 2, r * 2);
  ctx.restore();
  if (ring) {
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.strokeStyle = ring;
    ctx.lineWidth = Math.max(3, r / 16);
    ctx.stroke();
  }
}

function pill(ctx: CanvasRenderingContext2D, t: ShareTheme, text: string, x: number, y: number, px: number, align: 'left' | 'right' | 'center' = 'left'): number {
  ctx.font = `800 ${px}px ${FONT}`;
  const w = ctx.measureText(text).width + px * 1.3;
  const h = px * 1.7;
  const left = align === 'right' ? x - w : align === 'center' ? x - w / 2 : x;
  roundRect(ctx, left, y, w, h, h / 2);
  ctx.fillStyle = t.accent;
  ctx.fill();
  ctx.fillStyle = t.accentInk;
  ctx.textAlign = 'left';
  ctx.fillText(text, left + px * 0.65, y + h * 0.7);
  return w;
}

/** One or two overlapping avatars centred on (cx, cy). */
function avatars(ctx: CanvasRenderingContext2D, icons: CanvasImageSource[], cx: number, cy: number, r: number, ring: string): number {
  if (icons.length >= 2) {
    circleImage(ctx, icons[0]!, cx - r * 0.55, cy, r, ring);
    circleImage(ctx, icons[1]!, cx + r * 0.55, cy, r, ring);
    return r * 3.1;
  }
  if (icons.length === 1) circleImage(ctx, icons[0]!, cx, cy, r, ring);
  return icons.length ? r * 2 : 0;
}

// ---------------------------------------------------------------------------------------------

export function drawShareCard(canvas: HTMLCanvasElement, d: ShareCardData): void {
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas-unavailable');
  const t = d.theme;
  ctx.textBaseline = 'alphabetic';

  // 1. Background colour
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, t.from);
  bg.addColorStop(1, t.to);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);
  const acc = parseHex(t.accent);
  if (acc) {
    const glow = ctx.createRadialGradient(W * 0.78, H * 0.62, 40, W * 0.78, H * 0.62, 900);
    glow.addColorStop(0, `rgba(${acc.join(',')},0.2)`);
    glow.addColorStop(1, `rgba(${acc.join(',')},0)`);
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);
  }

  // 2. Character art (bottom-right → ¾ of the way to the top-left) or a custom picture
  if (d.art) {
    const { w: iw, h: ih } = size(d.art.image);
    const { x, y } = d.art.offset ?? { x: 0, y: 0 };
    ctx.save();
    ctx.globalAlpha = Math.max(0.1, Math.min(1, d.art.strength));
    if (d.art.mode === 'cover') {
      const s = Math.max(W / iw, H / ih);
      ctx.drawImage(d.art.image, (W - iw * s) / 2 + x, (H - ih * s) / 2 + y, iw * s, ih * s);
    } else {
      const r = artRect(iw, ih);
      ctx.drawImage(d.art.image, r.x + x, r.y + y, r.w, r.h);
    }
    ctx.restore();
    // Scrim: strongest top-left where the text starts, clear toward the figure.
    const scrim = ctx.createLinearGradient(0, 0, W * 0.9, H * 0.75);
    scrim.addColorStop(0, `rgba(${t.scrim},0.82)`);
    scrim.addColorStop(0.45, `rgba(${t.scrim},0.38)`);
    scrim.addColorStop(1, `rgba(${t.scrim},0)`);
    ctx.fillStyle = scrim;
    ctx.fillRect(0, 0, W, H);
    if (d.art.mode === 'cover') {
      ctx.fillStyle = `rgba(${t.scrim},0.35)`;
      ctx.fillRect(0, 0, W, H);
    }
  }
  // Bottom fade keeps the watermark legible on any art.
  const foot = ctx.createLinearGradient(0, H - 260, 0, H);
  foot.addColorStop(0, `rgba(${t.scrim},0)`);
  foot.addColorStop(1, `rgba(${t.scrim},0.78)`);
  ctx.fillStyle = foot;
  ctx.fillRect(0, H - 260, W, 260);

  // 3. Small logo, top-right on the same rail as the header text
  const logoSize = 64;
  if (d.logo) {
    roundRect(ctx, W - PAD - logoSize, 70, logoSize, logoSize, 18);
    ctx.fillStyle = t.card;
    ctx.fill();
    ctx.drawImage(d.logo, W - PAD - logoSize + 6, 76, logoSize - 12, logoSize - 12);
  }

  // 4. Header
  let y = 70;
  const headW = W - PAD * 2 - (d.logo ? logoSize + 24 : 0);
  ctx.textAlign = 'left';
  if (d.showHeader) {
    ctx.fillStyle = t.muted;
    ctx.font = `700 28px ${FONT}`;
    ctx.fillText(fitText(ctx, d.brand, headW), PAD, y + 34);
    ctx.fillStyle = t.text;
    ctx.font = `900 66px ${FONT}`;
    ctx.fillText(fitText(ctx, d.gameName, headW), PAD, y + 110);
    y += 128;
  }
  if (d.uidLabel) {
    ctx.fillStyle = t.muted;
    ctx.font = `600 28px ${FONT}`;
    ctx.fillText(fitText(ctx, d.uidLabel, headW), PAD, y + 34);
    y += 50;
  }
  y = Math.max(y + 30, d.logo ? 170 : y + 30);

  const bottomLimit = H - 150; // the watermark band
  const inner = W - PAD * 2;

  // 5. Luck tier
  if (d.tier) {
    const h = 150;
    card(ctx, t, PAD, y, inner, h);
    roundRect(ctx, PAD + 22, y + 22, 106, 106, 26);
    ctx.fillStyle = t.accent;
    ctx.fill();
    ctx.fillStyle = t.accentInk;
    ctx.font = `900 ${d.tier.letter.length > 2 ? 46 : 64}px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText(d.tier.letter, PAD + 75, y + 98);
    ctx.textAlign = 'left';
    ctx.fillStyle = t.text;
    ctx.font = `800 40px ${FONT}`;
    ctx.fillText(fitText(ctx, d.tier.name, inner - 190), PAD + 156, y + 68);
    ctx.fillStyle = t.muted;
    ctx.font = `500 27px ${FONT}`;
    ctx.fillText(fitText(ctx, d.tier.detail, inner - 190), PAD + 156, y + 112);
    y += h + 28;
  }

  // 6. MVP highlight moments
  if (d.mvps.length) {
    const L = mvpLayout(d.mvps.length);
    const gap = 20;
    const rows = Math.ceil(d.mvps.length / L.columns);
    const needed = 46 + rows * L.cardH + (rows - 1) * gap;
    if (y + needed < bottomLimit) {
      ctx.fillStyle = t.accent;
      ctx.font = `800 26px ${FONT}`;
      ctx.fillText(`★ ${d.mvpHeading}`, PAD, y + 26);
      y += 46;
      const cw = (inner - (L.columns - 1) * gap) / L.columns;
      d.mvps.forEach((m, i) => {
        const cx = PAD + (i % L.columns) * (cw + gap);
        const cy = y + Math.floor(i / L.columns) * (L.cardH + gap);
        drawMvp(ctx, t, m, L, cx, cy, cw);
      });
      y += rows * L.cardH + (rows - 1) * gap + 28;
    }
  }

  // 7. Stat tiles, one row
  if (d.stats.length && y + 150 < bottomLimit) {
    const n = Math.min(4, d.stats.length);
    const gap = 16;
    const tw = (inner - (n - 1) * gap) / n;
    const valuePx = n <= 2 ? 62 : n === 3 ? 52 : 44;
    d.stats.slice(0, 4).forEach((s, i) => {
      const x = PAD + i * (tw + gap);
      card(ctx, t, x, y, tw, 140, 28);
      ctx.fillStyle = t.muted;
      ctx.font = `600 ${n === 4 ? 22 : 24}px ${FONT}`;
      ctx.fillText(fitText(ctx, s.label, tw - 44), x + 22, y + 44);
      ctx.fillStyle = t.text;
      ctx.font = `900 ${valuePx}px ${FONT}`;
      ctx.fillText(fitText(ctx, s.value, tw - 44), x + 22, y + 110);
    });
    y += 140 + 30;
  }

  // 8. Pity per pool, on a card so the numbers stay readable over the art
  if (d.pools.length) {
    const rowH = 76;
    const fit = Math.min(4, d.pools.length, Math.floor((bottomLimit - y - 40) / rowH));
    if (fit > 0) {
      const h = fit * rowH + 28;
      card(ctx, t, PAD, y, inner, h, 28);
      const x0 = PAD + 26;
      const iw = inner - 52;
      let ry = y + 20;
      for (const p of d.pools.slice(0, fit)) {
        ctx.fillStyle = t.text;
        ctx.font = `700 27px ${FONT}`;
        ctx.fillText(fitText(ctx, p.name, iw * 0.58), x0, ry + 28);
        ctx.textAlign = 'right';
        ctx.fillStyle = t.muted;
        ctx.font = `600 25px ${FONT}`;
        ctx.fillText(fitText(ctx, p.status ? `${p.pity}/${p.hardPity} · ${p.status}` : `${p.pity}/${p.hardPity}`, iw * 0.4), x0 + iw, ry + 28);
        ctx.textAlign = 'left';
        roundRect(ctx, x0, ry + 42, iw, 12, 6);
        ctx.fillStyle = t.cardStroke;
        ctx.fill();
        const frac = Math.min(1, p.pity / p.hardPity);
        if (frac > 0) {
          roundRect(ctx, x0, ry + 42, Math.max(12, iw * frac), 12, 6);
          ctx.fillStyle = t.accent;
          ctx.fill();
        }
        ry += rowH;
      }
      y += h + 28;
    }
  }

  // 9. Recent 5★ chips
  if (d.recent.length && y + 100 < bottomLimit) {
    ctx.fillStyle = t.muted;
    ctx.font = `700 26px ${FONT}`;
    ctx.fillText(d.recentHeading, PAD, y + 26);
    y += 44;
    const chipH = 60;
    let x = PAD;
    for (const r of d.recent.slice(0, 12)) {
      ctx.font = `700 26px ${FONT}`;
      const label = `${r.name} ${r.pity}`;
      const iconW = r.icon ? 48 : 0;
      const w = Math.min(ctx.measureText(label).width + 40 + iconW, inner);
      if (x + w > W - PAD) {
        x = PAD;
        y += chipH + 12;
      }
      if (y + chipH > bottomLimit) break;
      roundRect(ctx, x, y, w, chipH, chipH / 2);
      ctx.fillStyle = r.featured === false ? t.card : t.accent;
      ctx.fill();
      if (r.featured === false) {
        ctx.setLineDash([8, 6]);
        ctx.strokeStyle = t.muted;
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.setLineDash([]);
      }
      if (r.icon) circleImage(ctx, r.icon, x + 30, y + chipH / 2, 22);
      ctx.fillStyle = r.featured === false ? t.text : t.accentInk;
      ctx.fillText(fitText(ctx, label, w - 40 - iconW), x + 20 + iconW, y + 40);
      x += w + 12;
    }
  }

  // 10. Watermark — always present, not editable
  ctx.textAlign = 'center';
  ctx.fillStyle = t.text;
  ctx.globalAlpha = 0.86;
  ctx.font = `700 26px ${FONT}`;
  ctx.fillText(fitText(ctx, d.watermark, inner), W / 2, H - 66);
  ctx.globalAlpha = 1;
  ctx.textAlign = 'left';
}

function drawMvp(ctx: CanvasRenderingContext2D, t: ShareTheme, m: ShareMvp, L: MvpLayout, x: number, y: number, w: number) {
  const h = L.cardH;
  card(ctx, t, x, y, w, h, L.columns === 1 ? 36 : 28, t.accent);
  const pad = L.columns === 1 ? 36 : 22;
  const badgePx = L.columns === 1 ? 28 : L.titlePx >= 40 ? 24 : 21;

  if (L.iconSide) {
    // Icon on the left, text column on the right (1 or 4 highlights).
    const iconCx = x + pad + L.iconR * (m.icons.length >= 2 ? 1.55 : 1);
    const iconW = avatars(ctx, m.icons, iconCx, y + h / 2, L.iconR, t.accent);
    const tx = x + pad + (iconW ? iconW + 26 : 0);
    const tw = x + w - pad - tx;
    let ty = y + (L.columns === 1 ? 64 : 40);
    pill(ctx, t, m.badge, tx, ty - badgePx * 1.1, badgePx);
    ty += badgePx * 1.5;
    ctx.fillStyle = t.text;
    ctx.font = `900 ${L.titlePx}px ${FONT}`;
    ctx.fillText(fitText(ctx, m.title, tw), tx, ty + L.titlePx * 0.9);
    ty += L.titlePx * 1.15;
    ctx.fillStyle = t.muted;
    ctx.font = `600 ${L.columns === 1 ? 30 : 24}px ${FONT}`;
    const lines = [L.showPool ? m.pool : '', [L.showDate ? m.date : '', L.showPity ? m.pityLabel ?? '' : ''].filter(Boolean).join(' · ')].filter(Boolean);
    for (const line of lines) {
      ty += L.columns === 1 ? 44 : 32;
      ctx.fillText(fitText(ctx, line, tw), tx, ty);
    }
    return;
  }

  // Icon on top, centred text below (2, 3, 5–6 highlights).
  const cx = x + w / 2;
  const iconCy = y + pad + L.iconR + 6;
  avatars(ctx, m.icons, cx, iconCy, L.iconR, t.accent);
  let ty = (m.icons.length ? iconCy + L.iconR : y + pad) + 16;
  ctx.textAlign = 'center';
  ctx.fillStyle = t.text;
  ctx.font = `900 ${L.titlePx}px ${FONT}`;
  ty += L.titlePx;
  ctx.fillText(fitText(ctx, m.title, w - pad * 2), cx, ty);
  ty += 12;
  pill(ctx, t, m.badge, cx, ty, badgePx, 'center');
  ty += badgePx * 1.7;
  ctx.textAlign = 'center';
  ctx.fillStyle = t.muted;
  ctx.font = `600 ${L.titlePx >= 40 ? 24 : 21}px ${FONT}`;
  const lines = [L.showPool ? m.pool : '', [L.showDate ? m.date : '', L.showPity ? m.pityLabel ?? '' : ''].filter(Boolean).join(' · ')].filter(Boolean);
  for (const line of lines) {
    ty += L.titlePx >= 40 ? 36 : 30;
    if (ty > y + h - 12) break;
    ctx.fillText(fitText(ctx, line, w - pad * 2), cx, ty);
  }
  ctx.textAlign = 'left';
}

// ---------------------------------------------------------------------------------------------

export function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('toBlob-failed'))), 'image/png'),
  );
}

/** Use the native share sheet (mobile → stories) when available, otherwise download. */
export async function shareOrDownload(blob: Blob, filename: string, text: string): Promise<'shared' | 'downloaded'> {
  const file = new File([blob], filename, { type: 'image/png' });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], text });
      return 'shared';
    } catch (err) {
      if ((err as Error).name === 'AbortError') return 'shared';
    }
  }
  downloadBlob(blob, filename);
  return 'downloaded';
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Copies the image to the clipboard where the browser allows it. */
export async function copyImage(blob: Blob): Promise<boolean> {
  const Item = (globalThis as { ClipboardItem?: typeof ClipboardItem }).ClipboardItem;
  if (!Item || !navigator.clipboard?.write) return false;
  try {
    await navigator.clipboard.write([new Item({ 'image/png': blob })]);
    return true;
  } catch {
    return false;
  }
}

/** 123456789 → 12****789 so screenshots don't leak a full UID. */
export function maskUid(uid: string): string {
  if (uid.length <= 5) return uid;
  return `${uid.slice(0, 2)}${'*'.repeat(uid.length - 5)}${uid.slice(-3)}`;
}
