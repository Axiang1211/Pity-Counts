import { MetadataIndex, type GameMetadata } from '../src/core/metadata';
import type { GachaRecord, GameId } from '../src/core/types';

let seq = 1000000000000000000n;

export function rec(partial: Partial<GachaRecord> & { gachaType: string }): GachaRecord {
  seq += 1n;
  return {
    id: String(seq),
    uid: '800000001',
    itemId: '',
    name: 'x',
    itemType: 'Weapon',
    rank: 3,
    time: '2024-01-01 12:00:00',
    ...partial,
  };
}

/** n filler 3★ pulls followed by one item. */
export function pulls(gachaType: string, fillers: number, last: Partial<GachaRecord>, time = '2024-01-01 12:00:00'): GachaRecord[] {
  const out: GachaRecord[] = [];
  for (let i = 0; i < fillers; i++) out.push(rec({ gachaType, time }));
  out.push(rec({ gachaType, time, ...last }));
  return out;
}

export function testMeta(game: GameId, extra: Partial<GameMetadata> = {}): MetadataIndex {
  return new MetadataIndex(game, {
    schema: 1,
    game,
    updatedAt: '2024-01-01T00:00:00Z',
    items: {
      '10000002': { r: 5, t: 'character', n: { 'zh-tw': '神里綾華', 'zh-cn': '神里绫华', en: 'Kamisato Ayaka' } },
      '10000003': { r: 5, t: 'character', n: { 'zh-tw': '琴', 'zh-cn': '琴', en: 'Jean' } },
      '10000052': { r: 5, t: 'character', n: { 'zh-tw': '雷電將軍', 'zh-cn': '雷电将军', en: 'Raiden Shogun' } },
      '11509': { r: 5, t: 'weapon', n: { en: 'Mistsplitter Reforged' } },
    },
    banners: [
      { g: '301', s: '2024-01-01T06:00:00+08:00', e: '2024-01-21T14:59:59+08:00', up5: ['10000002'], up4: [] },
      { g: '400', s: '2024-01-01T06:00:00+08:00', e: '2024-01-21T14:59:59+08:00', up5: ['10000052'], up4: [] },
      { g: '301', s: '2024-01-21T18:00:00+08:00', e: '2024-02-10T14:59:59+08:00', up5: ['10000052'], up4: [] },
    ],
    ...extra,
  });
}
