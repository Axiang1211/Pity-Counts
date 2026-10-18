import type { GachaRecord } from './types';

export interface MonthBucket {
  /** "YYYY-MM", server-local time like the records. */
  month: string;
  r3: number;
  r4: number;
  r5: number;
  total: number;
}

function nextMonth(m: string): string {
  const [y, mo] = m.split('-').map(Number) as [number, number];
  return mo === 12 ? `${y + 1}-01` : `${y}-${String(mo + 1).padStart(2, '0')}`;
}

/** Pulls per calendar month by rarity, oldest first, with empty months filled in. */
export function monthlyPulls(records: Pick<GachaRecord, 'time' | 'rank'>[]): MonthBucket[] {
  const byMonth = new Map<string, MonthBucket>();
  for (const r of records) {
    const month = r.time.slice(0, 7);
    if (!/^\d{4}-\d{2}$/.test(month)) continue;
    const b = byMonth.get(month) ?? { month, r3: 0, r4: 0, r5: 0, total: 0 };
    if (r.rank >= 5) b.r5 += 1;
    else if (r.rank === 4) b.r4 += 1;
    else b.r3 += 1;
    b.total += 1;
    byMonth.set(month, b);
  }
  const months = [...byMonth.keys()].sort();
  if (!months.length) return [];
  const out: MonthBucket[] = [];
  for (let m = months[0]!; m <= months.at(-1)!; m = nextMonth(m)) {
    out.push(byMonth.get(m) ?? { month: m, r3: 0, r4: 0, r5: 0, total: 0 });
  }
  return out;
}

/** A round axis maximum: 1, 2 or 5 × 10ⁿ at or above the value. */
export function niceMax(v: number): number {
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  return ([1, 2, 5, 10].find((k) => k * p >= v) ?? 10) * p;
}
