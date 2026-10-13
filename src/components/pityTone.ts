import type { PoolRule } from '../core/types';

/** Colour class for a 5★ pity number (always shown next to the number itself). */
export function pityTone(rule: PoolRule, pity: number): 'good' | 'mid' | 'high' {
  if (pity < rule.hardPity * 0.45) return 'good';
  if (pity < rule.softPityStart) return 'mid';
  return 'high';
}
