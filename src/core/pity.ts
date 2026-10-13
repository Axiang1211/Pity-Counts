import type { MetadataIndex } from './metadata';
import type { Account, GachaRecord, PoolRule } from './types';

export interface FiveStarPull {
  record: GachaRecord;
  /** Pulls spent on this 5★, counted from the previous one in the same pool. */
  pity: number;
  /** true = featured, false = lost 50/50 (or 75/25), undefined = unknown or not tracked. */
  featured?: boolean;
  /** This 5★ came while a guarantee was active (previous 5★ was off-banner). */
  guaranteed: boolean;
}

export interface PoolAnalysis {
  rule: PoolRule;
  total: number;
  /** Pulls since the last 5★. */
  pity: number;
  /** Pulls since the last 4★ or better. */
  pity4: number;
  fiveStars: FiveStarPull[];
  fourStarCount: number;
  /** Mean pulls per 5★ (completed 5★ only). */
  avgPity: number | null;
  /** Total pulls in this pool divided by featured 5★ obtained. */
  pullsPerFeatured: number | null;
  wins: number;
  losses: number;
  /** 5★ that were guaranteed after a loss (excluded from the win rate). */
  guaranteedHits: number;
  /** Next 5★ is guaranteed featured. null when unknown or not applicable. */
  guaranteeNext: boolean | null;
  /** Consecutive non-guaranteed 50/50 losses (Genshin's "Capturing Radiance" builds on this). */
  lossStreak: number;
  firstTime?: string;
  lastTime?: string;
}

/** Records must be sorted ascending by id — see {@link sortRecords}. */
export function analysePool(
  rule: PoolRule,
  records: GachaRecord[],
  meta: MetadataIndex | undefined,
  timezone: number,
): PoolAnalysis {
  const own = records.filter((r) => rule.gachaTypes.includes(r.gachaType));
  const tracked = rule.featuredRate !== undefined;
  const fiveStars: FiveStarPull[] = [];
  let pity = 0;
  let pity4 = 0;
  let fourStarCount = 0;
  let wins = 0;
  let losses = 0;
  let guaranteedHits = 0;
  let lossStreak = 0;
  // null until we know: a gap in metadata makes the guarantee state unknowable from then on
  // until the next featured/non-featured 5★ resolves it.
  let guarantee: boolean | null = tracked ? false : null;

  for (const r of own) {
    pity += 1;
    pity4 += 1;
    if (r.rank === 4) {
      fourStarCount += 1;
      pity4 = 0;
    }
    if (r.rank !== 5) continue;
    pity4 = 0;
    const featured = tracked ? meta?.isFeatured(r, timezone) : undefined;
    const wasGuaranteed = guarantee === true;
    fiveStars.push({ record: r, pity, featured, guaranteed: wasGuaranteed });
    pity = 0;
    if (!tracked) continue;
    if (featured === undefined) {
      guarantee = null;
      continue;
    }
    if (wasGuaranteed) {
      guaranteedHits += 1;
      guarantee = false;
      continue;
    }
    if (featured) {
      wins += 1;
      lossStreak = 0;
      guarantee = false;
    } else {
      losses += 1;
      lossStreak += 1;
      guarantee = true;
    }
  }

  const completed = fiveStars.length;
  const featuredCount = fiveStars.filter((f) => f.featured).length;
  return {
    rule,
    total: own.length,
    pity,
    pity4,
    fiveStars,
    fourStarCount,
    avgPity: completed ? fiveStars.reduce((s, f) => s + f.pity, 0) / completed : null,
    pullsPerFeatured: tracked && featuredCount ? (own.length - pity) / featuredCount : null,
    wins,
    losses,
    guaranteedHits,
    guaranteeNext: guarantee,
    lossStreak,
    firstTime: own[0]?.time,
    lastTime: own.at(-1)?.time,
  };
}

/**
 * Chronological order: by server-local time (same timezone within an account), then by id,
 * which orders the pulls of one ten-pull. Time first keeps spreadsheet imports — whose ids are
 * derived — correctly interleaved with real API ids.
 */
export function sortRecords(records: GachaRecord[]): GachaRecord[] {
  return records.sort((a, b) => (a.time < b.time ? -1 : a.time > b.time ? 1 : compareId(a.id, b.id)));
}

/** Compare numeric string ids without precision loss (ids exceed 2^53). */
export function compareId(a: string, b: string): number {
  if (a.length !== b.length) return a.length - b.length;
  return a < b ? -1 : a > b ? 1 : 0;
}

export interface AccountAnalysis {
  pools: PoolAnalysis[];
  totalPulls: number;
  totalFiveStars: number;
}

export function analyseAccount(account: Account, meta: MetadataIndex): AccountAnalysis {
  const sorted = sortRecords([...account.records]);
  const pools = meta.definition.pools
    .map((rule) => analysePool(rule, sorted, meta, account.timezone))
    .filter((p) => p.total > 0 || !p.rule.hideWhenEmpty);
  return {
    pools,
    totalPulls: pools.reduce((s, p) => s + p.total, 0),
    totalFiveStars: pools.reduce((s, p) => s + p.fiveStars.length, 0),
  };
}
