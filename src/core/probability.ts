import type { PoolAnalysis } from './pity';
import type { PoolRule } from './types';

/**
 * Community-estimated soft-pity model: a flat base rate, then a linear increase from the
 * soft pity pull onwards, capped by hard pity. Parameters live in the pool rules (and can be
 * hot-updated through metadata).
 */
export function ratePerPull(rule: PoolRule, n: number): number {
  if (n >= rule.hardPity) return 1;
  const boost = n >= rule.softPityStart ? (n - rule.softPityStart + 1) * rule.softPityStep : 0;
  return Math.min(1, rule.baseRate + boost);
}

/** pmf[n - 1] = P(the first 5★ lands on pull n). */
export function pityPmf(rule: PoolRule): number[] {
  const pmf: number[] = [];
  let survive = 1;
  for (let n = 1; n <= rule.hardPity; n++) {
    const p = ratePerPull(rule, n);
    pmf.push(survive * p);
    survive *= 1 - p;
    if (survive <= 0) break;
  }
  return pmf;
}

export function pmfStats(pmf: number[]): { mean: number; variance: number } {
  let mean = 0;
  let second = 0;
  pmf.forEach((p, i) => {
    const n = i + 1;
    mean += p * n;
    second += p * n * n;
  });
  return { mean, variance: second - mean * mean };
}

/** Expected pulls per featured 5★, accounting for the guarantee after a loss. */
export function expectedPullsPerFeatured(rule: PoolRule): number | null {
  if (rule.featuredRate === undefined) return null;
  const { mean } = pmfStats(pityPmf(rule));
  // Win immediately with probability r, otherwise one extra (guaranteed) 5★: E[5★] = 2 - r.
  return mean * (2 - rule.featuredRate);
}

// --- Normal distribution helpers -------------------------------------------------------------

function erf(x: number): number {
  // Abramowitz & Stegun 7.1.26 (max error 1.5e-7).
  const sign = x < 0 ? -1 : 1;
  const t = 1 / (1 + 0.3275911 * Math.abs(x));
  const y =
    1 -
    ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) *
      t *
      Math.exp(-x * x);
  return sign * y;
}

export function normalCdf(z: number): number {
  return 0.5 * (1 + erf(z / Math.SQRT2));
}

/** Inverse standard normal CDF (Acklam's rational approximation). */
export function normalInv(p: number): number {
  const q = Math.min(Math.max(p, 1e-9), 1 - 1e-9);
  const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239];
  const b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572];
  const c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
  const lo = 0.02425;
  if (q < lo) {
    const r = Math.sqrt(-2 * Math.log(q));
    return (((((c[0]! * r + c[1]!) * r + c[2]!) * r + c[3]!) * r + c[4]!) * r + c[5]!) /
      ((((d[0]! * r + d[1]!) * r + d[2]!) * r + d[3]!) * r + 1);
  }
  if (q > 1 - lo) return -normalInv(1 - q);
  const r = q - 0.5;
  const s = r * r;
  return ((((((a[0]! * s + a[1]!) * s + a[2]!) * s + a[3]!) * s + a[4]!) * s + a[5]!) * r) /
    (((((b[0]! * s + b[1]!) * s + b[2]!) * s + b[3]!) * s + b[4]!) * s + 1);
}

// --- Luck -------------------------------------------------------------------------------------

const EXACT_LIMIT = 12;

/**
 * Share of players (under the model) who needed *more* pulls than `sum` for `n` 5★,
 * i.e. how many you out-lucked. Ties count half.
 */
export function pityPercentile(rule: PoolRule, n: number, sum: number): number {
  const pmf = pityPmf(rule);
  if (n <= 0) return 0.5;
  if (n <= EXACT_LIMIT) {
    let dist = [1]; // dist[s] = P(sum == s)
    for (let k = 0; k < n; k++) {
      const next = new Array<number>(dist.length + pmf.length).fill(0);
      dist.forEach((pd, s) => {
        if (pd === 0) return;
        pmf.forEach((pp, i) => {
          next[s + i + 1]! += pd * pp;
        });
      });
      dist = next;
    }
    let above = 0;
    for (let s = sum + 1; s < dist.length; s++) above += dist[s]!;
    return above + 0.5 * (dist[sum] ?? 0);
  }
  const { mean, variance } = pmfStats(pmf);
  return normalCdf((n * mean - sum) / Math.sqrt(n * variance));
}

/** Share of players with fewer featured wins than `wins` in `trials` coin flips at `rate`. */
export function winPercentile(rate: number, trials: number, wins: number): number {
  if (trials <= 0) return 0.5;
  // Exact binomial; trials are small (a few dozen at most).
  const binom = (k: number) => {
    let c = 1;
    for (let i = 0; i < k; i++) c = (c * (trials - i)) / (i + 1);
    return c * rate ** k * (1 - rate) ** (trials - k);
  };
  let below = 0;
  for (let k = 0; k < wins; k++) below += binom(k);
  return below + 0.5 * binom(wins);
}

export type LuckTier = 'SSS' | 'S' | 'A' | 'B' | 'C' | 'D';

export interface LuckResult {
  /** 0..1 — share of (simulated) players you were luckier than. */
  percentile: number;
  tier: LuckTier;
  /** Fewer than 3 5★ in total: the rating is mostly noise. */
  lowConfidence: boolean;
  pityPercentile: number | null;
  winPercentile: number | null;
  /** Average 5★ pity across the pools that were evaluated. */
  avgPity: number | null;
  /** Model expectation for the same pools, weighted by their 5★ counts. */
  expectedAvgPity: number | null;
}

export function tierFor(percentile: number): LuckTier {
  if (percentile >= 0.95) return 'SSS';
  if (percentile >= 0.8) return 'S';
  if (percentile >= 0.6) return 'A';
  if (percentile >= 0.4) return 'B';
  if (percentile >= 0.2) return 'C';
  return 'D';
}

/**
 * Combine every non-beginner pool into a single rating with Stouffer's method: each pool's
 * pity percentile and each 50/50 record become z-scores, which are averaged.
 */
export function evaluateLuck(pools: PoolAnalysis[]): LuckResult {
  const pityZ: number[] = [];
  const winZ: number[] = [];
  let pitySum = 0;
  let fiveCount = 0;
  let expectedSum = 0;
  for (const p of pools) {
    if (p.rule.kind === 'beginner' || p.fiveStars.length === 0) continue;
    const n = p.fiveStars.length;
    const sum = p.fiveStars.reduce((s, f) => s + f.pity, 0);
    pityZ.push(normalInv(pityPercentile(p.rule, n, sum)));
    pitySum += sum;
    fiveCount += n;
    expectedSum += n * pmfStats(pityPmf(p.rule)).mean;
    const trials = p.wins + p.losses;
    if (p.rule.featuredRate !== undefined && trials > 0) {
      winZ.push(normalInv(winPercentile(p.rule.featuredRate, trials, p.wins)));
    }
  }
  const stouffer = (zs: number[]) => zs.reduce((s, z) => s + z, 0) / Math.sqrt(zs.length);
  const all = [...pityZ, ...winZ];
  const percentile = all.length ? normalCdf(stouffer(all)) : 0.5;
  return {
    percentile,
    tier: tierFor(percentile),
    lowConfidence: fiveCount < 3,
    pityPercentile: pityZ.length ? normalCdf(stouffer(pityZ)) : null,
    winPercentile: winZ.length ? normalCdf(stouffer(winZ)) : null,
    avgPity: fiveCount ? pitySum / fiveCount : null,
    expectedAvgPity: fiveCount ? expectedSum / fiveCount : null,
  };
}
