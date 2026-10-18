import RULES_JSON from './farm-rules.json';

/**
 * Dreamsworld 農場 gacha (/gacha in the Discord game). Records come from our own backend
 * (/api/farm/*), which holds the farm API key and only ever asks for the logged-in player.
 */
export interface FarmRecord {
  id: number;
  /** Server time, GMT+8, "YYYY-MM-DD HH:mm:ss". */
  time: string;
  stars: number;
  /** Pulls since the previous 5★, this one included (the server's own counter). */
  pullNo5: number | null;
  /** Pulls since the previous 4★-or-better, this one included. */
  pullNo4: number | null;
  batchId: string | null;
  itemKey: string;
  name: string;
  kind: string | null;
}

export type FarmStatus = 'ok' | 'no-data' | 'maintenance' | 'unavailable' | 'busy';

export interface FarmRules {
  costPerPull: number;
  maxMulti: number;
  historyDays: number;
  five: { base: number; softPityStart: number; softPityStep: number; hardPity: number };
  four: { base: number; hardPity: number };
}

export const FARM_RULES: FarmRules = RULES_JSON;

/** Newest first, one row per id. */
export function mergeFarm(a: FarmRecord[], b: FarmRecord[]): FarmRecord[] {
  const byId = new Map<number, FarmRecord>();
  for (const r of [...b, ...a]) byId.set(r.id, r);
  return [...byId.values()].sort((x, y) => y.id - x.id);
}

/** Farm times are GMT+8 without an offset. */
export function farmEpoch(time: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/.exec(time);
  if (!m) return Number.NaN;
  const [, y, mo, d, h, mi, s] = m.map(Number) as number[];
  return Date.UTC(y!, mo! - 1, d!, h! - 8, mi!, s!);
}

/** Chance that pull number `n` (counted since the last 5★) is a 5★. */
export function fiveStarChance(n: number, rules: FarmRules = FARM_RULES): number {
  const { base, softPityStart, softPityStep, hardPity } = rules.five;
  if (n >= hardPity) return 1;
  return Math.min(1, base + Math.max(0, n - softPityStart + 1) * softPityStep);
}

/** Chance that the next pull is 4★ or better, given both counters. */
export function fourPlusChance(n5: number, n4: number, rules: FarmRules = FARM_RULES): number {
  if (n4 >= rules.four.hardPity) return 1;
  return Math.min(1, rules.four.base + fiveStarChance(n5, rules));
}

export interface FarmPity {
  /** Pulls since the last 5★ / 4★+; null = unknown (no pull in the API's 90-day window). */
  five: number | null;
  four: number | null;
  /** Counters from the newest record we have, even when too old to trust. */
  lastKnown: { five: number | null; four: number | null; time: string } | null;
  /** Chance that the next pull is 5★ / 4★-or-better. */
  nextFive: number | null;
  nextFour: number | null;
}

/** From the newest record: a 5★ resets the 5★ counter, any 4★+ resets the 4★ counter. */
export function farmPity(records: FarmRecord[], now = Date.now(), rules: FarmRules = FARM_RULES): FarmPity {
  const latest = records[0];
  if (!latest) return { five: null, four: null, lastKnown: null, nextFive: null, nextFour: null };
  const five = latest.stars >= 5 ? 0 : latest.pullNo5;
  const four = latest.stars >= 4 ? 0 : latest.pullNo4;
  const lastKnown = { five, four, time: latest.time };
  // The API only reaches back 90 days; past that, pulls we can't see may have happened.
  if (now - farmEpoch(latest.time) > rules.historyDays * 24 * 3600_000) {
    return { five: null, four: null, lastKnown, nextFive: null, nextFour: null };
  }
  return {
    five,
    four,
    lastKnown,
    nextFive: five === null ? null : fiveStarChance(five + 1, rules),
    nextFour: five === null || four === null ? null : fourPlusChance(five + 1, four + 1, rules),
  };
}

export interface FarmStats {
  total: number;
  coins: number;
  five: number;
  four: number;
  /** Mean pulls per 5★, from the server's counter on each 5★. */
  avgFive: number | null;
  /** 5★ pulls, newest first, with the pulls each one took. */
  fiveList: { record: FarmRecord; pity: number | null }[];
}

export function farmStats(records: FarmRecord[], rules: FarmRules = FARM_RULES): FarmStats {
  const fives = records.filter((r) => r.stars >= 5);
  const pities = fives.map((r) => r.pullNo5).filter((n): n is number => n !== null);
  return {
    total: records.length,
    coins: records.length * rules.costPerPull,
    five: fives.length,
    four: records.filter((r) => r.stars === 4).length,
    avgFive: pities.length ? pities.reduce((s, n) => s + n, 0) / pities.length : null,
    fiveList: fives.map((record) => ({ record, pity: record.pullNo5 })),
  };
}

export type FarmUnit = { kind: 'single'; record: FarmRecord } | { kind: 'batch'; id: string; records: FarmRecord[] };

/** Groups each multi-pull (same batch_id, adjacent) so it can be shown collapsed. */
export function groupBatches(records: FarmRecord[]): FarmUnit[] {
  const units: FarmUnit[] = [];
  for (const r of records) {
    const prev = units.at(-1);
    if (r.batchId && prev?.kind === 'batch' && prev.id === r.batchId) prev.records.push(r);
    else if (r.batchId && prev?.kind === 'single' && prev.record.batchId === r.batchId) units[units.length - 1] = { kind: 'batch', id: r.batchId, records: [prev.record, r] };
    else units.push({ kind: 'single', record: r });
  }
  return units;
}

/** Tint for a 5★ pity value: early / average / deep into soft pity. */
export function farmPityTone(pity: number, rules: FarmRules = FARM_RULES): 'good' | 'mid' | 'high' {
  if (pity < rules.five.hardPity * 0.45) return 'good';
  if (pity < rules.five.softPityStart) return 'mid';
  return 'high';
}
