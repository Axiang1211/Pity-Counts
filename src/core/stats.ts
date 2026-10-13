import type { AccountAnalysis } from './pity';
import type { GameId } from './types';

/**
 * Opt-in anonymous statistics. Only aggregate numbers leave the browser: per pool, how many
 * pulls, a histogram of 5★ pity values and the 50/50 tally. No item names, no timestamps, no
 * UID — just a one-way hash used to replace (not duplicate) a player's previous contribution.
 * The server additionally HMACs that hash with a secret before storing it.
 */
export interface PoolContribution {
  pool: string;
  pulls: number;
  /** pityHist[i] = number of 5★ obtained at pity i + 1. */
  pityHist: number[];
  wins: number;
  losses: number;
}

export interface Contribution {
  game: GameId;
  contributor: string;
  pools: PoolContribution[];
}

export interface GlobalPoolStats {
  contributors: number;
  pulls: number;
  fiveStars: number;
  pityHist: number[];
  wins: number;
  losses: number;
  /** avgHist[i] = contributors whose average 5★ pity rounds to i. */
  avgHist: number[];
}

export interface GlobalStats {
  game: GameId;
  updatedAt: string;
  pools: Record<string, GlobalPoolStats>;
}

async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export async function buildContribution(game: GameId, uid: string, analysis: AccountAnalysis): Promise<Contribution> {
  const pools = analysis.pools
    .filter((p) => p.total > 0)
    .map((p) => {
      const pityHist = new Array<number>(p.rule.hardPity).fill(0);
      for (const f of p.fiveStars) {
        const i = Math.min(Math.max(f.pity, 1), p.rule.hardPity) - 1;
        pityHist[i]! += 1;
      }
      return { pool: p.rule.id, pulls: p.total, pityHist, wins: p.wins, losses: p.losses };
    });
  return { game, contributor: await sha256Hex(`pity-counts:${game}:${uid}`), pools };
}

export async function submitContribution(c: Contribution): Promise<void> {
  const res = await fetch('/api/stats', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(c),
  });
  if (!res.ok) throw new Error(`stats-http-${res.status}`);
}

/** `available: false` when the deployment has no D1 database bound (the API answers 503). */
export async function fetchGlobalStats(game: GameId): Promise<{ available: boolean; stats?: GlobalStats }> {
  try {
    const res = await fetch(`/api/stats?game=${game}`);
    if (!res.ok) return { available: false };
    const body = (await res.json()) as GlobalStats | { disabled: true };
    if ('disabled' in body) return { available: false };
    return { available: true, stats: body };
  } catch {
    return { available: false };
  }
}

/** Share of site contributors whose average pity was *higher* (worse) than `avg`. */
export function sitePercentile(stats: GlobalPoolStats, avg: number): number | null {
  const total = stats.avgHist.reduce((s, n) => s + n, 0);
  if (total < 10) return null;
  const bucket = Math.round(avg);
  let worse = 0;
  stats.avgHist.forEach((n, i) => {
    if (i > bucket) worse += n;
    else if (i === bucket) worse += n / 2;
  });
  return worse / total;
}
