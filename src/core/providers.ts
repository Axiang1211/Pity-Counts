import type { GameId } from './types';

/**
 * Data sources shown in the game switcher. HoYoverse titles are live; Dreamsworld 農場
 * (API at dcplay.dreamsworld.top) is reserved for when its gacha-history API ships — implement
 * `fetchRecords` against that API and flip `enabled`.
 */
export interface ProviderInfo {
  id: GameId | 'dcplay';
  nameKey: string;
  enabled: boolean;
  /** Theme key used for `data-theme` on <html>. */
  theme: string;
  homepage?: string;
}

export const PROVIDERS: ProviderInfo[] = [
  { id: 'hk4e', nameKey: 'game.hk4e', enabled: true, theme: 'hk4e' },
  { id: 'hkrpg', nameKey: 'game.hkrpg', enabled: true, theme: 'hkrpg' },
  { id: 'nap', nameKey: 'game.nap', enabled: true, theme: 'nap' },
  { id: 'dcplay', nameKey: 'game.dcplay', enabled: false, theme: 'dcplay', homepage: 'https://dcplay.dreamsworld.top' },
];
