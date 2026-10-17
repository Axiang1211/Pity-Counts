/**
 * Renders a 1080×1920 (9:16, Instagram / Threads story size) summary card on a canvas.
 * Pure drawing — all text is passed in already translated.
 */
export interface ShareMvpData {
  /** Short tag such as "雙黃" or "8 抽出金". */
  badge: string;
  /** Main item name(s), e.g. "七七 + 桑多涅". */
  title: string;
  /** Pool name + date, e.g. "角色活動祈願 · 2026-07-16". */
  subtitle: string;
  /** Section label, e.g. "MVP 高光時刻". */
  heading?: string;
  /** Loaded character / weapon icon images (1 or 2). */
  icons?: CanvasImageSource[];
}

export interface ShareCardData {
  title: string;
  gameName: string;
  /** Empty string hides the UID line. */
  uidLabel: string;
  tier: string;
  tierCaption: string;
  showTier?: boolean;
  mvp?: ShareMvpData;
  stats: Array<{ label: string; value: string }>;
  pools: Array<{ name: string; pity: number; hardPity: number; status: string }>;
  recentHeading: string;
  recent: Array<{ name: string; pity: number; featured?: boolean; icon?: CanvasImageSource }>;
  footer: string;
  showFooter?: boolean;
  /** Site logo drawn in the top-right corner (already loaded). */
  logo?: CanvasImageSource;
  showLogo?: boolean;
  /** Optional background character illustration or custom uploaded image. */
  bgImage?: CanvasImageSource;
  bgMode?: 'character' | 'cover';
  bgCharName?: string;
  theme: { from: string; to: string; accent: string; text: string; muted: string; card: string };
}

const W = 1080;
const H = 1920;
const FONT = '"Plus Jakarta Sans", "Noto Sans TC", "Noto Sans SC", "PingFang TC", "Microsoft JhengHei", system-ui, sans-serif';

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

function drawCircleImage(
  ctx: CanvasRenderingContext2D,
  img: CanvasImageSource,
  cx: number,
  cy: number,
  radius: number,
  borderColor?: string,
  borderWidth = 4,
) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.closePath();
  ctx.clip();
  ctx.drawImage(img, cx - radius, cy - radius, radius * 2, radius * 2);
  ctx.restore();
  if (borderColor && borderWidth > 0) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.strokeStyle = borderColor;
    ctx.lineWidth = borderWidth;
    ctx.stroke();
    ctx.restore();
  }
}

export function drawShareCard(canvas: HTMLCanvasElement, d: ShareCardData): void {
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas-unavailable');
  const { theme } = d;

  // 1. Base Gradient Background
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, theme.from);
  bg.addColorStop(1, theme.to);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Ambient decorative glow
  const glow = ctx.createRadialGradient(W * 0.82, 260, 20, W * 0.82, 260, 560);
  glow.addColorStop(0, 'rgba(229, 169, 60, 0.22)');
  glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);

  // 2. Custom Background Image / Character Portrait
  if (d.bgImage) {
    ctx.save();
    if (d.bgMode === 'cover') {
      const iw = (d.bgImage as HTMLImageElement).naturalWidth || (d.bgImage as HTMLImageElement).width || W;
      const ih = (d.bgImage as HTMLImageElement).naturalHeight || (d.bgImage as HTMLImageElement).height || H;
      const scale = Math.max(W / iw, H / ih);
      const dw = iw * scale;
      const dh = ih * scale;
      ctx.globalAlpha = 0.34;
      ctx.drawImage(d.bgImage, (W - dw) / 2, (H - dh) / 2, dw, dh);
      ctx.globalAlpha = 1;
      const overlay = ctx.createLinearGradient(0, 0, 0, H);
      overlay.addColorStop(0, 'rgba(11, 12, 16, 0.55)');
      overlay.addColorStop(0.5, 'rgba(11, 12, 16, 0.72)');
      overlay.addColorStop(1, 'rgba(11, 12, 16, 0.88)');
      ctx.fillStyle = overlay;
      ctx.fillRect(0, 0, W, H);
    } else {
      // Atmospheric Character Watermark in upper-right + soft circular portrait halo
      const size = 540;
      const cx = W - 210;
      const cy = 310;
      ctx.globalAlpha = 0.16;
      ctx.beginPath();
      ctx.arc(cx, cy, size / 2, 0, Math.PI * 2);
      ctx.closePath();
      ctx.clip();
      ctx.drawImage(d.bgImage, cx - size / 2, cy - size / 2, size, size);
    }
    ctx.restore();
  }

  const pad = 72;
  const showLogo = d.showLogo !== false && !!d.logo;
  // Shrunk logo size (from 196px down to 84px as requested)
  const logoSize = 84;
  if (showLogo && d.logo) {
    ctx.save();
    roundRect(ctx, W - pad - logoSize, 74, logoSize, logoSize, 22);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.fill();
    ctx.drawImage(d.logo, W - pad - logoSize + 6, 80, logoSize - 12, logoSize - 12);
    ctx.restore();
  }

  // 3. Header (Title, Game Name, optional UID, optional Background Character pill)
  const headWidth = W - pad * 2 - (showLogo ? logoSize + 24 : 0);
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  ctx.fillStyle = theme.muted;
  ctx.font = `600 30px ${FONT}`;
  ctx.fillText(d.title, pad, 114);

  ctx.fillStyle = theme.text;
  ctx.font = `800 62px ${FONT}`;
  ctx.fillText(fitText(ctx, d.gameName, headWidth), pad, 186);

  let y = 216;
  if (d.uidLabel) {
    ctx.fillStyle = theme.muted;
    ctx.font = `500 30px ${FONT}`;
    ctx.fillText(d.uidLabel, pad, y + 24);
    y += 46;
  }

  if (d.bgImage && d.bgMode !== 'cover' && d.bgCharName) {
    // Small character badge next to header or top-right under logo
    const badgeText = `★ ${d.bgCharName}`;
    ctx.font = `600 24px ${FONT}`;
    const bw = Math.min(ctx.measureText(badgeText).width + 72, 360);
    const bx = W - pad - bw;
    const by = showLogo ? 174 : 96;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
    roundRect(ctx, bx, by, bw, 48, 24);
    ctx.fill();
    drawCircleImage(ctx, d.bgImage, bx + 26, by + 24, 18, theme.accent, 2);
    ctx.fillStyle = theme.text;
    ctx.fillText(fitText(ctx, badgeText, bw - 66), bx + 52, by + 32);
  }

  y = Math.max(y + 24, 280);

  // 4. Hero Section: Luck Tier and/or MVP Highlight Moment
  const showTier = d.showTier !== false;
  const hasMvp = !!d.mvp;

  if (showTier && hasMvp && d.mvp) {
    // Dual Hero Layout: Compact Tier Card on Left + MVP Highlight Card on Right
    const tierW = 310;
    const gap = 24;
    const mvpW = W - pad * 2 - tierW - gap;
    const boxH = 260;

    // Left: Luck Tier
    ctx.fillStyle = theme.card;
    roundRect(ctx, pad, y, tierW, boxH, 32);
    ctx.fill();
    ctx.fillStyle = theme.accent;
    ctx.font = `900 132px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText(d.tier, pad + tierW / 2, y + 155);
    ctx.fillStyle = theme.text;
    ctx.font = `600 26px ${FONT}`;
    ctx.fillText(fitText(ctx, d.tierCaption.split('·')[0]?.trim() || d.tierCaption, tierW - 32), pad + tierW / 2, y + 216);
    ctx.textAlign = 'left';

    // Right: MVP Highlight Card
    const mx = pad + tierW + gap;
    ctx.save();
    ctx.fillStyle = theme.card;
    roundRect(ctx, mx, y, mvpW, boxH, 32);
    ctx.fill();
    ctx.strokeStyle = theme.accent;
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.restore();

    drawMvpContent(ctx, d.mvp, mx, y, mvpW, boxH, theme, true);
    y += boxH + 34;
  } else if (hasMvp && d.mvp) {
    // Full-width MVP Highlight Spotlight Card
    const boxH = 276;
    ctx.save();
    ctx.fillStyle = theme.card;
    roundRect(ctx, pad, y, W - pad * 2, boxH, 36);
    ctx.fill();
    ctx.strokeStyle = theme.accent;
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.restore();

    drawMvpContent(ctx, d.mvp, pad, y, W - pad * 2, boxH, theme, false);
    y += boxH + 34;
  } else if (showTier) {
    // Classic Full-width Luck Tier Card
    const boxH = 280;
    ctx.fillStyle = theme.card;
    roundRect(ctx, pad, y, W - pad * 2, boxH, 36);
    ctx.fill();
    ctx.fillStyle = theme.accent;
    ctx.font = `900 176px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText(d.tier, W / 2, y + 178);
    ctx.fillStyle = theme.text;
    ctx.font = `600 34px ${FONT}`;
    ctx.fillText(fitText(ctx, d.tierCaption, W - pad * 3), W / 2, y + 240);
    ctx.textAlign = 'left';
    y += boxH + 34;
  }

  // 5. Stat tiles (up to 4, responsive 1 or 2 rows)
  if (d.stats.length > 0) {
    const visibleStats = d.stats.slice(0, 4);
    const cols = visibleStats.length === 1 ? 1 : 2;
    const tileW = (W - pad * 2 - (cols - 1) * 24) / cols;
    const tileH = 138;
    visibleStats.forEach((s, i) => {
      const col = i % cols;
      const row = Math.floor(i / cols);
      const x = pad + col * (tileW + 24);
      const ty = y + row * (tileH + 20);
      ctx.fillStyle = theme.card;
      roundRect(ctx, x, ty, tileW, tileH, 26);
      ctx.fill();
      ctx.fillStyle = theme.muted;
      ctx.font = `500 26px ${FONT}`;
      ctx.fillText(fitText(ctx, s.label, tileW - 52), x + 26, ty + 46);
      ctx.fillStyle = theme.text;
      ctx.font = `800 52px ${FONT}`;
      ctx.fillText(fitText(ctx, s.value, tileW - 52), x + 26, ty + 110);
    });
    const rowsCount = Math.ceil(visibleStats.length / cols);
    y += rowsCount * (tileH + 20) + 24;
  }

  // 6. Pools: current pity bars
  if (d.pools.length > 0) {
    y += 14;
    for (const p of d.pools.slice(0, 4)) {
      if (y + 84 > H - 140) break;
      ctx.fillStyle = theme.text;
      ctx.font = `600 29px ${FONT}`;
      ctx.fillText(fitText(ctx, p.name, 560), pad, y);
      ctx.textAlign = 'right';
      ctx.fillStyle = theme.muted;
      ctx.font = `500 27px ${FONT}`;
      ctx.fillText(
        fitText(ctx, p.status ? `${p.pity}/${p.hardPity} · ${p.status}` : `${p.pity}/${p.hardPity}`, 380),
        W - pad,
        y,
      );
      ctx.textAlign = 'left';
      ctx.fillStyle = theme.card;
      roundRect(ctx, pad, y + 15, W - pad * 2, 16, 8);
      ctx.fill();
      ctx.fillStyle = theme.accent;
      const frac = Math.min(1, p.pity / p.hardPity);
      if (frac > 0) {
        roundRect(ctx, pad, y + 15, Math.max(16, (W - pad * 2) * frac), 16, 8);
        ctx.fill();
      }
      y += 88;
    }
  }

  // 7. Recent 5★ Chips (with optional circular avatar icon inside each chip!)
  if (d.recent.length > 0 && y + 100 < H - 120) {
    y += 14;
    ctx.fillStyle = theme.muted;
    ctx.font = `600 28px ${FONT}`;
    ctx.fillText(d.recentHeading, pad, y);
    y += 22;
    const chipH = 62;
    let x = pad;
    ctx.font = `700 27px ${FONT}`;
    for (const r of d.recent.slice(0, 12)) {
      const label = `${r.name} ${r.pity}`;
      const hasIcon = !!r.icon;
      const iconPad = hasIcon ? 50 : 0;
      const w = Math.min(ctx.measureText(label).width + 44 + iconPad, W - pad * 2);
      if (x + w > W - pad) {
        x = pad;
        y += chipH + 14;
      }
      if (y + chipH > H - 130) break;
      ctx.fillStyle = r.featured === false ? theme.card : theme.accent;
      roundRect(ctx, x, y, w, chipH, 31);
      ctx.fill();
      if (hasIcon && r.icon) {
        drawCircleImage(ctx, r.icon, x + 31, y + chipH / 2, 23, 'rgba(0,0,0,0.18)', 2);
      }
      ctx.fillStyle = r.featured === false ? theme.text : theme.from;
      ctx.fillText(fitText(ctx, label, w - 44 - iconPad), x + 22 + iconPad, y + 41);
      x += w + 14;
    }
  }

  // 8. Footer
  if (d.showFooter !== false && d.footer) {
    ctx.fillStyle = theme.muted;
    ctx.font = `500 25px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText(fitText(ctx, d.footer, W - pad * 2), W / 2, H - 68);
    ctx.textAlign = 'left';
  }
}

function drawMvpContent(
  ctx: CanvasRenderingContext2D,
  mvp: ShareMvpData,
  x: number,
  y: number,
  w: number,
  h: number,
  theme: ShareCardData['theme'],
  compact: boolean,
) {
  const innerPad = compact ? 28 : 40;
  // Top crown heading + highlight badge pill
  ctx.fillStyle = theme.accent;
  ctx.font = `800 ${compact ? 22 : 24}px ${FONT}`;
  const heading = `★ ${mvp.heading || 'MVP HIGHLIGHT'}`;
  ctx.fillText(heading, x + innerPad, y + 48);

  // Badge pill on top-right of MVP box
  ctx.font = `800 ${compact ? 24 : 26}px ${FONT}`;
  const badgeW = ctx.measureText(mvp.badge).width + 36;
  const bx = x + w - innerPad - badgeW;
  const by = y + 20;
  ctx.fillStyle = theme.accent;
  roundRect(ctx, bx, by, badgeW, 42, 21);
  ctx.fill();
  ctx.fillStyle = theme.from;
  ctx.fillText(mvp.badge, bx + 18, by + 30);

  // Avatar(s) on the left of MVP body
  const icons = mvp.icons ?? [];
  const avatarR = compact ? 48 : 58;
  const avatarCy = y + h / 2 + 18;
  let textLeft = x + innerPad;

  if (icons.length >= 2) {
    drawCircleImage(ctx, icons[0]!, x + innerPad + avatarR, avatarCy, avatarR, theme.accent, 4);
    drawCircleImage(ctx, icons[1]!, x + innerPad + avatarR * 2.2, avatarCy, avatarR, theme.accent, 4);
    textLeft = x + innerPad + avatarR * 3.2 + 24;
  } else if (icons.length === 1) {
    drawCircleImage(ctx, icons[0]!, x + innerPad + avatarR, avatarCy, avatarR, theme.accent, 4);
    textLeft = x + innerPad + avatarR * 2 + 24;
  }

  const availW = x + w - innerPad - textLeft;
  ctx.fillStyle = theme.text;
  ctx.font = `800 ${compact ? 40 : 52}px ${FONT}`;
  ctx.fillText(fitText(ctx, mvp.title, availW), textLeft, avatarCy + 4);

  ctx.fillStyle = theme.muted;
  ctx.font = `500 ${compact ? 24 : 28}px ${FONT}`;
  ctx.fillText(fitText(ctx, mvp.subtitle, availW), textLeft, avatarCy + (compact ? 42 : 48));
}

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

/** 123456789 → 12****789 so screenshots don't leak a full UID. */
export function maskUid(uid: string): string {
  if (uid.length <= 5) return uid;
  return `${uid.slice(0, 2)}${'*'.repeat(uid.length - 5)}${uid.slice(-3)}`;
}
