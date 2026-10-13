import type { PoolAnalysis } from './pity';
import type { GachaRecord } from './types';

/**
 * Notable moments worth celebrating. Shown as badges today; the same detector is meant to
 * feed the planned Discord bot ("someone just pulled double gold!").
 */
export type Highlight =
  | { type: 'double-gold'; poolId: string; time: string; records: GachaRecord[] }
  | { type: 'early-gold'; poolId: string; record: GachaRecord; pity: number };

export const EARLY_GOLD_MAX_PITY = 10;

export function findHighlights(pools: PoolAnalysis[]): Highlight[] {
  const out: Highlight[] = [];
  for (const p of pools) {
    // A ten-pull writes ten records with an identical timestamp.
    const byTime = new Map<string, GachaRecord[]>();
    for (const f of p.fiveStars) {
      const list = byTime.get(f.record.time) ?? [];
      list.push(f.record);
      byTime.set(f.record.time, list);
      if (f.pity <= EARLY_GOLD_MAX_PITY) {
        out.push({ type: 'early-gold', poolId: p.rule.id, record: f.record, pity: f.pity });
      }
    }
    for (const [time, records] of byTime) {
      if (records.length >= 2) out.push({ type: 'double-gold', poolId: p.rule.id, time, records });
    }
  }
  const timeOf = (h: Highlight) => (h.type === 'double-gold' ? h.time : h.record.time);
  return out.sort((a, b) => (timeOf(a) < timeOf(b) ? 1 : -1));
}
