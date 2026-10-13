/** Game business codes, matching the UIGF v4 top-level keys. */
export type GameId = 'hk4e' | 'hkrpg' | 'nap';

export const GAME_IDS: readonly GameId[] = ['hk4e', 'hkrpg', 'nap'];

export type Locale = 'zh-TW' | 'zh-CN' | 'en';

/** Language keys used inside metadata files (lower-case, API style). */
export type MetaLang = 'zh-tw' | 'zh-cn' | 'en';

export type ItemKind = 'character' | 'weapon' | 'bangboo';

/**
 * One pull. Field values are kept as strings exactly like the official API / UIGF so that
 * export is lossless. `rank` is normalised to the 3/4/5 scale for every game
 * (Zenless Zone Zero reports B/A/S as 2/3/4).
 */
export interface GachaRecord {
  /** 19-digit, monotonically increasing per account. Used for ordering and de-duplication. */
  id: string;
  uid: string;
  /** Raw gacha_type as reported by the game (e.g. Genshin "400" = Character Event Wish-2). */
  gachaType: string;
  /** Honkai: Star Rail banner id. */
  gachaId?: string;
  itemId: string;
  name: string;
  itemType: string;
  rank: 3 | 4 | 5;
  /** Server-local time, "YYYY-MM-DD HH:mm:ss". */
  time: string;
  count?: string;
  lang?: string;
  /**
   * 'excel': imported from a spreadsheet without real pull ids (e.g. paimon.moe); the id was
   * derived from the time. Replaced automatically once the same pull arrives from the API.
   */
  source?: 'excel';
}

export interface SavedGachaUrl {
  url: string;
  savedAt: number;
}

export interface Account {
  /** `${game}:${uid}` */
  key: string;
  game: GameId;
  uid: string;
  /** Hours offset of the game server, as in UIGF `timezone`. */
  timezone: number;
  lang: string;
  region?: string;
  nickname?: string;
  records: GachaRecord[];
  createdAt: number;
  updatedAt: number;
  /** Last successful fetch from the official API (AuthKey). */
  lastFetchedAt?: number;
  /** Last import from a UIGF / SRGF file. */
  lastImportedAt?: number;
  /** Local-only copy of the AuthKey URL, so a re-fetch within 24h needs no new link. */
  savedUrl?: SavedGachaUrl;
}

export function accountKey(game: GameId, uid: string): string {
  return `${game}:${uid}`;
}

/** Pity / probability rules for one pity pool (several gacha_types may share one pool). */
export interface PoolRule {
  /** Stable key, by convention the main gacha_type. */
  id: string;
  /** Raw gacha_types whose pulls count toward this pool's pity. */
  gachaTypes: string[];
  /** Values sent as the gacha type query parameter when fetching from the API. */
  fetchTypes: string[];
  /** HoYoverse serves some banners from a separate endpoint (Star Rail collaborations). */
  endpoint?: 'standard' | 'collab';
  kind: 'character' | 'weapon' | 'standard' | 'beginner' | 'chronicled' | 'bangboo';
  /** i18n key for the pool name. */
  nameKey: string;
  hardPity: number;
  /** First pull number whose rate is boosted (soft pity). */
  softPityStart: number;
  /** Base 5★ rate per pull. */
  baseRate: number;
  /** Rate added for every pull from softPityStart onwards. */
  softPityStep: number;
  /** Chance that a 5★ is the featured item (0.5 = 50/50). Absent = not tracked. */
  featuredRate?: number;
  /** Shown only when the account has pulls in it. */
  hideWhenEmpty?: boolean;
}
