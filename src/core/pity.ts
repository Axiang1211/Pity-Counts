import type { MetadataIndex } from './metadata';
import type { Account, GachaRecord, ItemKind, PoolRule } from './types';

/** Result of a 5★/4★ against the banner's rate-up. 'none' = not tracked (standard banners, 3★). */
export type PullOutcome = 'won' | 'lost' | 'guaranteed' | 'unknown' | 'none';

export interface FiveStarPull {
  record: GachaRecord;
  /** Pulls spent on this 5★, counted from the previous one in the same pool. */
  pity: number;
  /** true = featured, false = lost 50/50 (or 75/25), undefined = unknown or not tracked. */
  featured?: boolean;
  /** This 5★ came while a guarantee was active (previous 5★ was off-banner). */
  guaranteed: boolean;
}

/** One row of the banner history table. */
export interface HistoryRow {
  record: GachaRecord;
  /** 1-based position of the pull within this pool. */
  roll: number;
  /** Pulls spent on this item at its rarity (5★ since last 5★, 4★ since last 4★+); 1 for 3★. */
  pity: number;
  kind: ItemKind | 'unknown';
  outcome: PullOutcome;
}

export interface KindStats {
  count: number;
  avgPity: number | null;
}

/** Rate-up bookkeeping for one rarity. */
export interface RarityStats extends KindStats {
  characters: KindStats;
  weapons: KindStats;
  wins: number;
  losses: number;
  guaranteedHits: number;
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
  five: RarityStats;
  four: RarityStats;
  /** Every pull, oldest first. */
  history: HistoryRow[];
  firstTime?: string;
  lastTime?: string;
}

/** Item category from metadata, falling back to the record's own (localised) item_type. */
export function itemKind(record: GachaRecord, meta: MetadataIndex | undefined): ItemKind | 'unknown' {
  const id = meta ? meta.resolveItemId(record) : record.itemId;
  const fromMeta = id ? meta?.item(id)?.t : undefined;
  if (fromMeta) return fromMeta;
  const type = record.itemType.toLowerCase();
  if (/character|角色|代理人|agent/.test(type)) return 'character';
  if (/bangboo|邦布/.test(type)) return 'bangboo';
  if (type) return 'weapon';
  return 'unknown';
}

/** Tracks one rarity's rate-up results and the "next one is guaranteed" state. */
class RateUpTracker {
  wins = 0;
  losses = 0;
  guaranteedHits = 0;
  lossStreak = 0;
  // null = unknowable until the next resolved pull (metadata gap).
  guarantee: boolean | null;

  constructor(readonly tracked: boolean) {
    this.guarantee = tracked ? false : null;
  }

  record(featured: boolean | undefined): PullOutcome {
    if (!this.tracked) return 'none';
    const wasGuaranteed = this.guarantee === true;
    if (featured === undefined) {
      this.guarantee = null;
      return 'unknown';
    }
    if (wasGuaranteed) {
      this.guaranteedHits += 1;
      this.guarantee = false;
      return 'guaranteed';
    }
    if (featured) {
      this.wins += 1;
      this.lossStreak = 0;
      this.guarantee = false;
      return 'won';
    }
    this.losses += 1;
    this.lossStreak += 1;
    this.guarantee = true;
    return 'lost';
  }
}

function mean(values: number[]): number | null {
  return values.length ? values.reduce((s, v) => s + v, 0) / values.length : null;
}

function rarityStats(rows: HistoryRow[], tracker: RateUpTracker): RarityStats {
  const of = (k: ItemKind) => rows.filter((r) => r.kind === k).map((r) => r.pity);
  return {
    count: rows.length,
    avgPity: mean(rows.map((r) => r.pity)),
    characters: { count: of('character').length, avgPity: mean(of('character')) },
    weapons: { count: of('weapon').length, avgPity: mean(of('weapon')) },
    wins: tracker.wins,
    losses: tracker.losses,
    guaranteedHits: tracker.guaranteedHits,
  };
}

/** Records must be in chronological order — see {@link sortRecords}. */
export function analysePool(
  rule: PoolRule,
  records: GachaRecord[],
  meta: MetadataIndex | undefined,
  timezone: number,
): PoolAnalysis {
  const own = records.filter((r) => rule.gachaTypes.includes(r.gachaType));
  const tracked = rule.featuredRate !== undefined;
  const t5 = new RateUpTracker(tracked);
  const t4 = new RateUpTracker(tracked);
  const fiveStars: FiveStarPull[] = [];
  const history: HistoryRow[] = [];
  let pity = 0;
  let pity4 = 0;

  own.forEach((r, i) => {
    pity += 1;
    pity4 += 1;
    const kind = itemKind(r, meta);
    if (r.rank === 5) {
      const featured = tracked ? meta?.isFeatured(r, timezone) : undefined;
      const guaranteed = t5.guarantee === true;
      const outcome = t5.record(featured);
      fiveStars.push({ record: r, pity, featured, guaranteed });
      history.push({ record: r, roll: i + 1, pity, kind, outcome });
      pity = 0;
      pity4 = 0;
    } else if (r.rank === 4) {
      const featured = tracked ? meta?.isFeatured(r, timezone) : undefined;
      history.push({ record: r, roll: i + 1, pity: pity4, kind, outcome: t4.record(featured) });
      pity4 = 0;
    } else {
      history.push({ record: r, roll: i + 1, pity: 1, kind, outcome: 'none' });
    }
  });

  const completed = fiveStars.length;
  const featuredCount = fiveStars.filter((f) => f.featured).length;
  const fourRows = history.filter((h) => h.record.rank === 4);
  return {
    rule,
    total: own.length,
    pity,
    pity4,
    fiveStars,
    fourStarCount: fourRows.length,
    avgPity: completed ? fiveStars.reduce((s, f) => s + f.pity, 0) / completed : null,
    pullsPerFeatured: tracked && featuredCount ? (own.length - pity) / featuredCount : null,
    wins: t5.wins,
    losses: t5.losses,
    guaranteedHits: t5.guaranteedHits,
    guaranteeNext: t5.guarantee,
    lossStreak: t5.lossStreak,
    five: rarityStats(history.filter((h) => h.record.rank === 5), t5),
    four: rarityStats(fourRows, t4),
    history,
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
