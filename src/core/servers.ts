import type { GameId } from './types';

/**
 * Game servers. HoYoverse keeps every server on a fixed UTC offset (America is UTC-5 all year),
 * which decides how in-game times map to real time — needed when a file (e.g. a paimon.moe
 * Excel export) doesn't say. `china` selects the mainland client/API.
 */
export interface ServerOption {
  id: string;
  /** i18n key */
  nameKey: string;
  timezone: number;
  china: boolean;
}

const GLOBAL: ServerOption[] = [
  { id: 'asia', nameKey: 'server.asia', timezone: 8, china: false },
  { id: 'america', nameKey: 'server.america', timezone: -5, china: false },
  { id: 'europe', nameKey: 'server.europe', timezone: 1, china: false },
  { id: 'cht', nameKey: 'server.cht', timezone: 8, china: false },
];
const CHINA: ServerOption = { id: 'china', nameKey: 'server.china', timezone: 8, china: true };

export const SERVERS: Record<GameId, ServerOption[]> = {
  hk4e: [...GLOBAL, CHINA],
  hkrpg: [...GLOBAL, CHINA],
  nap: [...GLOBAL, CHINA],
};

export function serverById(game: GameId, id: string | undefined): ServerOption {
  return SERVERS[game].find((s) => s.id === id) ?? SERVERS[game][0]!;
}

/** Best guess from a UID (used to pre-select the server). */
export function serverFromUid(game: GameId, uid: string): ServerOption | undefined {
  if (!/^\d{9,10}$/.test(uid)) return undefined;
  const list = SERVERS[game];
  const find = (id: string) => list.find((s) => s.id === id);
  if (game === 'nap') {
    if (uid.length === 8 || uid.length === 9) return CHINA;
    const p = uid.slice(0, 2);
    return p === '10' ? find('america') : p === '15' ? find('europe') : p === '17' ? find('cht') : find('asia');
  }
  const head = uid.length === 10 ? uid.slice(0, 2) : uid.slice(0, 1);
  if (head === '6') return find('america');
  if (head === '7') return find('europe');
  if (head === '8' || head === '18') return find('asia');
  if (head === '9') return find('cht');
  return CHINA; // 1, 2, 3, 5 = mainland (official / bilibili)
}
