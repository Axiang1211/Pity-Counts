import type { GameId, PoolRule } from './types';

export interface GameDefinition {
  id: GameId;
  nameKey: string;
  /** Query parameter names that carry the gacha type when calling getGachaLog. */
  gachaTypeParam: string;
  initTypeParam: string;
  /** Number of rarity steps the game reports (ZZZ: S=4, A=3, B=2). */
  rankOffset: 0 | 1;
  /** Default timezone used when the API / file doesn't say. */
  defaultTimezone: number;
  pools: PoolRule[];
}

const CHARACTER_90 = { hardPity: 90, softPityStart: 74, baseRate: 0.006, softPityStep: 0.06 };

export const DEFAULT_GAMES: Record<GameId, GameDefinition> = {
  hk4e: {
    id: 'hk4e',
    nameKey: 'game.hk4e',
    gachaTypeParam: 'gacha_type',
    initTypeParam: 'init_type',
    rankOffset: 0,
    defaultTimezone: 8,
    pools: [
      {
        id: '301', gachaTypes: ['301', '400'], fetchTypes: ['301'], kind: 'character',
        nameKey: 'pool.hk4e.301', ...CHARACTER_90, featuredRate: 0.5,
      },
      {
        id: '302', gachaTypes: ['302'], fetchTypes: ['302'], kind: 'weapon', nameKey: 'pool.hk4e.302',
        hardPity: 80, softPityStart: 63, baseRate: 0.007, softPityStep: 0.07, featuredRate: 0.75,
      },
      {
        id: '500', gachaTypes: ['500'], fetchTypes: ['500'], kind: 'chronicled',
        nameKey: 'pool.hk4e.500', ...CHARACTER_90, featuredRate: 0.5, hideWhenEmpty: true,
      },
      { id: '200', gachaTypes: ['200'], fetchTypes: ['200'], kind: 'standard', nameKey: 'pool.hk4e.200', ...CHARACTER_90 },
      {
        id: '100', gachaTypes: ['100'], fetchTypes: ['100'], kind: 'beginner',
        nameKey: 'pool.hk4e.100', ...CHARACTER_90, hideWhenEmpty: true,
      },
    ],
  },
  hkrpg: {
    id: 'hkrpg',
    nameKey: 'game.hkrpg',
    gachaTypeParam: 'gacha_type',
    initTypeParam: 'default_gacha_type',
    rankOffset: 0,
    defaultTimezone: 8,
    pools: [
      {
        id: '11', gachaTypes: ['11'], fetchTypes: ['11'], kind: 'character',
        nameKey: 'pool.hkrpg.11', ...CHARACTER_90, featuredRate: 0.5,
      },
      {
        id: '12', gachaTypes: ['12'], fetchTypes: ['12'], kind: 'weapon', nameKey: 'pool.hkrpg.12',
        hardPity: 80, softPityStart: 66, baseRate: 0.008, softPityStep: 0.07, featuredRate: 0.75,
      },
      {
        id: '21', gachaTypes: ['21'], fetchTypes: ['21'], endpoint: 'collab', kind: 'character',
        nameKey: 'pool.hkrpg.21', ...CHARACTER_90, featuredRate: 0.5, hideWhenEmpty: true,
      },
      {
        id: '22', gachaTypes: ['22'], fetchTypes: ['22'], endpoint: 'collab', kind: 'weapon', nameKey: 'pool.hkrpg.22',
        hardPity: 80, softPityStart: 66, baseRate: 0.008, softPityStep: 0.07, featuredRate: 0.75, hideWhenEmpty: true,
      },
      { id: '1', gachaTypes: ['1'], fetchTypes: ['1'], kind: 'standard', nameKey: 'pool.hkrpg.1', ...CHARACTER_90 },
      {
        id: '2', gachaTypes: ['2'], fetchTypes: ['2'], kind: 'beginner', nameKey: 'pool.hkrpg.2',
        hardPity: 50, softPityStart: 50, baseRate: 0.006, softPityStep: 0, hideWhenEmpty: true,
      },
    ],
  },
  nap: {
    id: 'nap',
    nameKey: 'game.nap',
    gachaTypeParam: 'real_gacha_type',
    initTypeParam: 'init_log_gacha_base_type',
    rankOffset: 1,
    defaultTimezone: 8,
    pools: [
      {
        id: '2', gachaTypes: ['2'], fetchTypes: ['2'], kind: 'character',
        nameKey: 'pool.nap.2', ...CHARACTER_90, featuredRate: 0.5,
      },
      {
        id: '3', gachaTypes: ['3'], fetchTypes: ['3'], kind: 'weapon', nameKey: 'pool.nap.3',
        hardPity: 80, softPityStart: 65, baseRate: 0.01, softPityStep: 0.06, featuredRate: 0.75,
      },
      {
        id: '102', gachaTypes: ['102'], fetchTypes: ['102'], kind: 'character',
        nameKey: 'pool.nap.102', ...CHARACTER_90, featuredRate: 0.5, hideWhenEmpty: true,
      },
      {
        id: '103', gachaTypes: ['103'], fetchTypes: ['103'], kind: 'weapon', nameKey: 'pool.nap.103',
        hardPity: 80, softPityStart: 65, baseRate: 0.01, softPityStep: 0.06, featuredRate: 0.75, hideWhenEmpty: true,
      },
      { id: '1', gachaTypes: ['1'], fetchTypes: ['1'], kind: 'standard', nameKey: 'pool.nap.1', ...CHARACTER_90 },
      {
        id: '5', gachaTypes: ['5'], fetchTypes: ['5'], kind: 'bangboo', nameKey: 'pool.nap.5',
        hardPity: 80, softPityStart: 65, baseRate: 0.01, softPityStep: 0.06,
      },
    ],
  },
};

/** Find the pity pool that a raw gacha_type belongs to. */
export function poolForGachaType(pools: PoolRule[], gachaType: string): PoolRule | undefined {
  return pools.find((p) => p.gachaTypes.includes(gachaType));
}

/**
 * Normalise a raw gacha_type for storage. Zenless Zone Zero has been seen to report
 * four-digit types such as "2001" for channel 2; those are folded back to the channel id.
 */
export function normaliseGachaType(game: GameId, raw: string | number): string {
  const s = String(raw).trim();
  if (game === 'nap' && /^\d{4}$/.test(s)) return String(Math.floor(Number(s) / 1000));
  return s;
}

/** Map a game-reported rank to the 3/4/5 scale. */
export function normaliseRank(game: GameId, raw: string | number): 3 | 4 | 5 {
  const n = Number(raw) + DEFAULT_GAMES[game].rankOffset;
  return n >= 5 ? 5 : n === 4 ? 4 : 3;
}

/** Inverse of {@link normaliseRank}, for export. */
export function exportRank(game: GameId, rank: 3 | 4 | 5): string {
  return String(rank - DEFAULT_GAMES[game].rankOffset);
}

/** Best-effort server timezone from a UID when neither API nor file reports one. */
export function guessTimezone(game: GameId, uid: string): number {
  if (game === 'nap') {
    // Global ZZZ UIDs are 10 digits: 10… America, 15… Europe, 13/17… Asia/TW-HK-MO.
    if (uid.length === 10) {
      if (uid.startsWith('10')) return -5;
      if (uid.startsWith('15')) return 1;
    }
    return 8;
  }
  const head = uid.length === 10 ? uid.slice(0, 2) : uid.slice(0, 1);
  if (head === '6') return -5;
  if (head === '7') return 1;
  return 8;
}

/** Premium currency per pull: Primogems, Stellar Jade and Polychromes all cost 160. */
export const PULL_COST = 160;
