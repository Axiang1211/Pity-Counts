import { describe, expect, it } from 'vitest';
import { decryptJson, DecryptError, encryptJson } from '../src/core/crypto';
import { guessTimezone, normaliseGachaType, normaliseRank } from '../src/core/games';
import { drawShareCard, maskUid, type ShareCardData } from '../src/core/share';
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

describe('drawShareCard customization', () => {
  function makeMockCanvas() {
    const drawnTexts: string[] = [];
    const drawnImages: Array<{ w: number; h: number }> = [];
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
      measureText: (s: string) => ({ width: s.length * 18 }),
      fillText: (s: string) => drawnTexts.push(s),
      drawImage: (_img: unknown, _x: number, _y: number, w: number, h: number) => drawnImages.push({ w, h }),
    };
    const canvas = {
      width: 0,
      height: 0,
      getContext: () => ctx,
    } as unknown as HTMLCanvasElement;
    return { canvas, drawnTexts, drawnImages };
  }

  const baseTheme: ShareCardData['theme'] = {
    from: '#101626',
    to: '#26304a',
    accent: '#e8c26a',
    text: '#ffffff',
    muted: 'rgba(255,255,255,0.72)',
    card: 'rgba(255,255,255,0.10)',
  };

  it('draws shrunk logo, background character badge, and dual Tier + MVP highlight', () => {
    const { canvas, drawnTexts, drawnImages } = makeMockCanvas();
    const fakeImg = { width: 256, height: 256 } as unknown as CanvasImageSource;
    drawShareCard(canvas, {
      title: 'Pity Counts',
      gameName: '原神',
      uidLabel: 'UID 831234942',
      tier: 'S',
      tierCaption: '歐洲人 · 擊敗 88% 玩家',
      showTier: true,
      mvp: {
        heading: 'MVP 高光時刻',
        badge: '雙黃',
        title: '七七 + 桑多涅',
        subtitle: '角色活動祈願 · 2026-07-16',
        icons: [fakeImg, fakeImg],
      },
      stats: [{ label: '總抽數', value: '828' }],
      pools: [{ name: '角色活動祈願', pity: 14, hardPity: 90, status: '50/50' }],
      recentHeading: '近期五星',
      recent: [{ name: '桑多涅', pity: 8, featured: true, icon: fakeImg }],
      footer: 'pity.example · 本地統計',
      showFooter: true,
      logo: fakeImg,
      showLogo: true,
      bgImage: fakeImg,
      bgMode: 'character',
      bgCharName: '桑多涅',
      theme: baseTheme,
    });

    expect(canvas.width).toBe(1080);
    expect(canvas.height).toBe(1920);
    // Logo drawn at 72x72 inside 84x84 badge (shrunk from 196)
    expect(drawnImages.some((d) => d.w === 72 && d.h === 72)).toBe(true);
    expect(drawnTexts).toContain('UID 831234942');
    expect(drawnTexts).toContain('★ 桑多涅');
    expect(drawnTexts).toContain('雙黃');
    expect(drawnTexts).toContain('七七 + 桑多涅');
  });

  it('hides UID, Tier, Logo, and Footer when toggled off and supports MVP-only mode', () => {
    const { canvas, drawnTexts } = makeMockCanvas();
    drawShareCard(canvas, {
      title: 'Pity Counts',
      gameName: '原神',
      uidLabel: '',
      tier: 'B',
      tierCaption: '普通人',
      showTier: false,
      mvp: {
        heading: 'MVP 高光時刻',
        badge: '2 抽出金',
        title: '愛可菲',
        subtitle: '角色活動祈願 · 2025-05-14',
      },
      stats: [],
      pools: [],
      recentHeading: '近期五星',
      recent: [],
      footer: 'pity.example · 本地統計',
      showFooter: false,
      showLogo: false,
      theme: baseTheme,
    });

    expect(drawnTexts).not.toContain('普通人');
    expect(drawnTexts).not.toContain('pity.example · 本地統計');
    expect(drawnTexts).toContain('2 抽出金');
    expect(drawnTexts).toContain('愛可菲');
  });
});

