import { describe, expect, it } from 'vitest';
import { DEFAULT_GAMES } from '../src/core/games';
import type { PoolAnalysis } from '../src/core/pity';
import {
  evaluateLuck,
  expectedPullsPerFeatured,
  normalCdf,
  normalInv,
  pityPercentile,
  pityPmf,
  pmfStats,
  tierFor,
  winPercentile,
} from '../src/core/probability';

const char = DEFAULT_GAMES.hk4e.pools.find((p) => p.id === '301')!;
const weapon = DEFAULT_GAMES.hk4e.pools.find((p) => p.id === '302')!;

describe('probability model', () => {
  it('pmf sums to 1 and stops at hard pity', () => {
    for (const game of Object.values(DEFAULT_GAMES)) {
      for (const rule of game.pools) {
        const pmf = pityPmf(rule);
        expect(pmf.length).toBeLessThanOrEqual(rule.hardPity);
        expect(pmf.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 9);
      }
    }
  });

  it('matches the widely quoted Genshin expectations', () => {
    // Community figures for this model: ~62.3 pulls per 5★ (character), ~53.2 (weapon).
    expect(pmfStats(pityPmf(char)).mean).toBeCloseTo(62.3, 0);
    expect(pmfStats(pityPmf(weapon)).mean).toBeCloseTo(53.2, 0);
    expect(expectedPullsPerFeatured(char)).toBeCloseTo(62.3 * 1.5, 0);
  });

  it('percentiles move the right way', () => {
    expect(pityPercentile(char, 1, 10)).toBeGreaterThan(0.9);
    expect(pityPercentile(char, 1, 89)).toBeLessThan(0.05);
    const mid = pityPercentile(char, 20, 20 * 62);
    expect(mid).toBeGreaterThan(0.3);
    expect(mid).toBeLessThan(0.7);
    expect(winPercentile(0.5, 4, 4)).toBeGreaterThan(0.9);
    expect(winPercentile(0.5, 4, 0)).toBeLessThan(0.1);
  });

  it('normal helpers are inverse of each other', () => {
    for (const p of [0.01, 0.2, 0.5, 0.8, 0.99]) expect(normalCdf(normalInv(p))).toBeCloseTo(p, 4);
  });

  it('tiers and combined luck', () => {
    expect(tierFor(0.97)).toBe('SSS');
    expect(tierFor(0.1)).toBe('D');
    const lucky = {
      rule: char,
      fiveStars: [10, 15, 20].map((pity) => ({ pity })),
      wins: 3,
      losses: 0,
    } as unknown as PoolAnalysis;
    const result = evaluateLuck([lucky]);
    expect(result.tier).toBe('SSS');
    expect(result.lowConfidence).toBe(false);
    expect(result.avgPity).toBe(15);
    expect(evaluateLuck([]).percentile).toBe(0.5);
  });
});
