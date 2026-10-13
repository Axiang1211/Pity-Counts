/**
 * Renders a 1080×1920 (9:16, Instagram / Threads story size) summary card on a canvas.
 * Pure drawing — all text is passed in already translated.
 */
export interface ShareCardData {
  title: string;
  gameName: string;
  uidLabel: string;
  tier: string;
  tierCaption: string;
  stats: Array<{ label: string; value: string }>;
  pools: Array<{ name: string; pity: number; hardPity: number; status: string }>;
  recentHeading: string;
  recent: Array<{ name: string; pity: number; featured?: boolean }>;
  footer: string;
  /** Site logo drawn in the top-right corner (already loaded). */
  logo?: CanvasImageSource;
  theme: { from: string; to: string; accent: string; text: string; muted: string; card: string };
}

const W = 1080;
const H = 1920;
const FONT = '"Noto Sans TC", "Noto Sans SC", "PingFang TC", "Microsoft JhengHei", system-ui, sans-serif';

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function fitText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let s = text;
  while (s.length > 1 && ctx.measureText(`${s}…`).width > maxWidth) s = s.slice(0, -1);
  return `${s}…`;
}

export function drawShareCard(canvas: HTMLCanvasElement, d: ShareCardData): void {
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('canvas-unavailable');
  const { theme } = d;

  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, theme.from);
  bg.addColorStop(1, theme.to);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  const pad = 72;
  const logoSize = 196;
  if (d.logo) ctx.drawImage(d.logo, W - pad - logoSize + 12, 52, logoSize, logoSize);
  const headWidth = W - pad * 2 - (d.logo ? logoSize : 0);
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = theme.muted;
  ctx.font = `600 34px ${FONT}`;
  ctx.fillText(d.title, pad, 130);
  ctx.fillStyle = theme.text;
  ctx.font = `800 64px ${FONT}`;
  ctx.fillText(fitText(ctx, d.gameName, headWidth), pad, 210);
  ctx.fillStyle = theme.muted;
  ctx.font = `500 32px ${FONT}`;
  ctx.fillText(d.uidLabel, pad, 262);

  // Luck tier
  ctx.fillStyle = theme.card;
  roundRect(ctx, pad, 310, W - pad * 2, 300, 36);
  ctx.fill();
  ctx.fillStyle = theme.accent;
  ctx.font = `900 190px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.fillText(d.tier, W / 2, 500);
  ctx.fillStyle = theme.text;
  ctx.font = `600 36px ${FONT}`;
  ctx.fillText(fitText(ctx, d.tierCaption, W - pad * 3), W / 2, 570);
  ctx.textAlign = 'left';

  // Stat tiles (2 × 2)
  const tileW = (W - pad * 2 - 24) / 2;
  d.stats.slice(0, 4).forEach((s, i) => {
    const x = pad + (i % 2) * (tileW + 24);
    const y = 650 + Math.floor(i / 2) * 170;
    ctx.fillStyle = theme.card;
    roundRect(ctx, x, y, tileW, 146, 28);
    ctx.fill();
    ctx.fillStyle = theme.muted;
    ctx.font = `500 28px ${FONT}`;
    ctx.fillText(fitText(ctx, s.label, tileW - 56), x + 28, y + 50);
    ctx.fillStyle = theme.text;
    ctx.font = `800 56px ${FONT}`;
    ctx.fillText(fitText(ctx, s.value, tileW - 56), x + 28, y + 118);
  });

  // Pools: current pity bars
  let y = 1070;
  for (const p of d.pools.slice(0, 4)) {
    ctx.fillStyle = theme.text;
    ctx.font = `600 30px ${FONT}`;
    ctx.fillText(fitText(ctx, p.name, 560), pad, y);
    ctx.textAlign = 'right';
    ctx.fillStyle = theme.muted;
    ctx.font = `500 28px ${FONT}`;
    ctx.fillText(fitText(ctx, p.status ? `${p.pity}/${p.hardPity} · ${p.status}` : `${p.pity}/${p.hardPity}`, 380), W - pad, y);
    ctx.textAlign = 'left';
    ctx.fillStyle = theme.card;
    roundRect(ctx, pad, y + 16, W - pad * 2, 18, 9);
    ctx.fill();
    ctx.fillStyle = theme.accent;
    const frac = Math.min(1, p.pity / p.hardPity);
    if (frac > 0) {
      roundRect(ctx, pad, y + 16, Math.max(18, (W - pad * 2) * frac), 18, 9);
      ctx.fill();
    }
    y += 96;
  }

  // Recent 5★
  y += 20;
  ctx.fillStyle = theme.muted;
  ctx.font = `600 30px ${FONT}`;
  ctx.fillText(d.recentHeading, pad, y);
  y += 24;
  const chipH = 64;
  let x = pad;
  ctx.font = `600 28px ${FONT}`;
  for (const r of d.recent.slice(0, 10)) {
    const label = `${r.name} ${r.pity}`;
    const w = Math.min(ctx.measureText(label).width + 48, W - pad * 2);
    if (x + w > W - pad) {
      x = pad;
      y += chipH + 16;
    }
    if (y + chipH > H - 160) break;
    ctx.fillStyle = r.featured === false ? theme.card : theme.accent;
    roundRect(ctx, x, y, w, chipH, 32);
    ctx.fill();
    ctx.fillStyle = r.featured === false ? theme.text : theme.from;
    ctx.fillText(fitText(ctx, label, w - 48), x + 24, y + 42);
    x += w + 16;
  }

  ctx.fillStyle = theme.muted;
  ctx.font = `500 26px ${FONT}`;
  ctx.textAlign = 'center';
  ctx.fillText(fitText(ctx, d.footer, W - pad * 2), W / 2, H - 80);
  ctx.textAlign = 'left';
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
