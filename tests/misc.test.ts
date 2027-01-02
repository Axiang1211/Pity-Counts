import { describe, expect, it } from 'vitest';
import { decryptJson, DecryptError, encryptJson } from '../src/core/crypto';
import { guessTimezone, normaliseGachaType, normaliseRank } from '../src/core/games';
import { artRect, contrast, drawShareCard, H, maskUid, mvpLayout, parseHex, presetTheme, THEME_PRESETS, themeFromColor, W, type ShareCardData } from '../src/core/share';
import { isAuthKeyExpired, staleness } from '../src/core/staleness';
import type { Account } from '../src/core/types';

const DAY = 24 * 3600 * 1000;

describe('crypto', () => {
  it('round-trips and rejects a wrong passphrase', async () => {
    const env = await encryptJson({ hello: '世界' }, 'correct horse');
    expect(env.data).not.toContain('hello');
    await expect(decryptJson(env, 'correct horse')).resolves.toEqual({ hello: '世界' });
    await expect(decryptJson(env, 'wrong horse')).rejects.toBeInstanceOf(DecryptError);
  });
});

describe('staleness', () => {
  const acc = (last: number) => ({ lastFetchedAt: last }) as Account;
  it('warns after 30 days and alarms after 150', () => {
    const now = Date.parse('2026-10-13T00:00:00Z');
    expect(staleness(undefined, now).level).toBe('never');
    expect(staleness(acc(now - 3 * DAY), now).level).toBe('fresh');
    expect(staleness(acc(now - 40 * DAY), now)).toMatchObject({ level: 'warn', days: 40, daysUntilLoss: 140 });
    expect(staleness(acc(now - 170 * DAY), now).level).toBe('danger');
    expect(isAuthKeyExpired(now - 25 * 3600 * 1000, now)).toBe(true);
    expect(isAuthKeyExpired(now - 3600 * 1000, now)).toBe(false);
  });
});

describe('game helpers', () => {
  it('normalises ZZZ ranks and channel ids', () => {
    expect(normaliseRank('nap', '4')).toBe(5);
    expect(normaliseRank('hk4e', '4')).toBe(4);
    expect(normaliseGachaType('nap', '2001')).toBe('2');
    expect(normaliseGachaType('nap', '102')).toBe('102');
    expect(normaliseGachaType('hk4e', '400')).toBe('400');
  });
  it('guesses server timezones', () => {
    expect(guessTimezone('hk4e', '612345678')).toBe(-5);
    expect(guessTimezone('hkrpg', '712345678')).toBe(1);
    expect(guessTimezone('hk4e', '812345678')).toBe(8);
  });
  it('masks UIDs for screenshots', () => {
    expect(maskUid('812345678')).toBe('81****678');
  });
});

describe('share card', () => {
  function makeMockCanvas() {
    const drawnTexts: string[] = [];
    const drawnImages: Array<{ x: number; y: number; w: number; h: number }> = [];
    const grad = { addColorStop: () => {} };
    const ctx = {
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 1,
      globalAlpha: 1,
      font: '',
      textAlign: 'left',
      textBaseline: 'alphabetic',
      createLinearGradient: () => grad,
      createRadialGradient: () => grad,
      fillRect: () => {},
      beginPath: () => {},
      moveTo: () => {},
      arcTo: () => {},
      arc: () => {},
      closePath: () => {},
      fill: () => {},
      stroke: () => {},
      clip: () => {},
      save: () => {},
      restore: () => {},
      setLineDash: () => {},
      measureText: (s: string) => ({ width: s.length * 18 }),
      fillText: (s: string) => drawnTexts.push(s),
      drawImage: (_img: unknown, x: number, y: number, w: number, h: number) => drawnImages.push({ x, y, w, h }),
    };
    const canvas = { width: 0, height: 0, getContext: () => ctx } as unknown as HTMLCanvasElement;
    return { canvas, drawnTexts, drawnImages };
  }

  const theme = presetTheme(THEME_PRESETS[0]!);
  const icon = { width: 256, height: 256 } as unknown as CanvasImageSource;
  const base: ShareCardData = {
    brand: 'Pity Counts',
    gameName: '原神',
    showHeader: true,
    uidLabel: 'UID 81****678',
    tier: { letter: 'S', name: '歐洲人', detail: '擊敗 88% 玩家' },
    mvpHeading: '高光時刻',
    mvps: [{ badge: '雙黃', title: '七七 + 桑多涅', pool: '角色活動祈願', date: '2026-07-16', icons: [icon, icon] }],
    stats: [{ label: '總抽數', value: '828' }],
    pools: [{ name: '角色活動祈願', pity: 14, hardPity: 90, status: '50/50' }],
    recentHeading: '近期五星',
    recent: [{ name: '桑多涅', pity: 8, featured: true, icon }],
    watermark: 'www.pitycounts.app.dreamsworld.top · 抽卡紀錄分析',
    theme,
  };

  it('places character art from the bottom-right corner over ¾ of the card', () => {
    const r = artRect(1280, 1216);
    expect(r.y + r.h).toBeCloseTo(H); // anchored to the bottom
    expect(r.h).toBeGreaterThanOrEqual(H * 0.75 - 0.01); // reaches ¾ up
    expect(r.x + r.w / 2).toBeCloseTo(W * 0.625); // centred in the right ¾
    const tall = artRect(1644, 1932);
    expect(tall.y).toBeCloseTo(H / 4);
  });

  it.each(['character', 'cover'] as const)('moves only the %s background without scaling it', (mode) => {
    const original = makeMockCanvas();
    const moved = makeMockCanvas();
    const art = { image: icon, mode, strength: 0.75 };
    drawShareCard(original.canvas, { ...base, logo: icon, art });
    drawShareCard(moved.canvas, { ...base, logo: icon, art: { ...art, offset: { x: -30, y: 60 } } });
    const [bg, ...foreground] = original.drawnImages;
    expect(moved.drawnImages).toEqual([{ ...bg, x: bg!.x - 30, y: bg!.y + 60 }, ...foreground]);
    expect(moved.drawnTexts).toEqual(original.drawnTexts);
  });

  it('shrinks highlight cards and their detail as more are chosen', () => {
    const sizes = [1, 2, 3, 4, 6].map(mvpLayout);
    for (let i = 1; i < sizes.length; i++) {
      expect(sizes[i]!.titlePx).toBeLessThanOrEqual(sizes[i - 1]!.titlePx);
      expect(sizes[i]!.iconR).toBeLessThanOrEqual(sizes[i - 1]!.iconR);
    }
    expect(mvpLayout(1)).toMatchObject({ showPool: true, showPity: true });
    expect(mvpLayout(6)).toMatchObject({ showPool: false, showDate: false, showPity: false });
  });

  it('picks readable text for any custom background colour', () => {
    const dark = themeFromColor('#102030', '#e8c26a');
    expect(dark.text).toBe('#ffffff');
    expect(dark.accent).toBe('#e8c26a');
    const light = themeFromColor('#f5efe0', '#e8c26a');
    expect(light.text).toBe('#231f1c');
    expect(light.accent).not.toBe('#e8c26a'); // too faint on a light background
    expect(contrast(parseHex(light.text)!, parseHex('#f5efe0')!)).toBeGreaterThan(7);
  });

  it('draws the chosen elements, a small logo and art, and always the watermark', () => {
    const { canvas, drawnTexts, drawnImages } = makeMockCanvas();
    drawShareCard(canvas, { ...base, logo: icon, art: { image: { width: 1280, height: 1216 } as unknown as CanvasImageSource, mode: 'character', strength: 0.75 } });
    expect([canvas.width, canvas.height]).toEqual([1080, 1920]);
    expect(drawnImages.some((d) => d.w === 52 && d.h === 52)).toBe(true); // 64 px logo badge
    expect(drawnImages.some((d) => Math.round(d.y + d.h) === H)).toBe(true); // art on the bottom edge
    for (const s of ['UID 81****678', '歐洲人', '雙黃', '七七 + 桑多涅', base.watermark]) expect(drawnTexts).toContain(s);
  });

  it('hides what the player turned off, but never the watermark', () => {
    const { canvas, drawnTexts } = makeMockCanvas();
    drawShareCard(canvas, { ...base, showHeader: false, uidLabel: '', tier: undefined, mvps: [], stats: [], pools: [], recent: [] });
    expect(drawnTexts).toEqual([base.watermark]);
  });
});
