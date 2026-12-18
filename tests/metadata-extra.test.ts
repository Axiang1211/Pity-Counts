import { describe, expect, it } from 'vitest';
import { mergeExtra } from '../scripts/metadata-extra.mjs';
import extraFile from '../scripts/metadata-extra.json';

const item = (en: string) => ({ r: 5, t: 'character', n: { en } });

describe('metadata-extra', () => {
  it('adds items and banners upstream does not have yet, in schedule order', () => {
    const items: Record<string, unknown> = { '1': item('Old') };
    const banners = [{ g: '301', s: '2026-12-01T06:00:00+08:00', e: '', up5: ['1'], up4: [] }];
    const added = mergeExtra(items, banners, {
      items: { '2': item('New') },
      banners: [{ g: '301', s: '2026-12-16T06:00:00+08:00', e: '2027-01-05T17:59:59+08:00', up5: ['2'], up4: ['1'], v: '7.3' }],
    });
    expect(added).toEqual({ items: 1, banners: 1 });
    expect(Object.keys(items)).toEqual(['1', '2']);
    expect(banners.map((b) => b.s.slice(0, 10))).toEqual(['2026-12-01', '2026-12-16']);
  });

  it('lets upstream win once it has the same item or the same banner slot', () => {
    const items: Record<string, unknown> = { '2': item('Upstream name') };
    const banners = [{ g: '301', s: '2026-12-16T06:00:00+08:00', e: '', up5: ['2'], up4: [] }];
    const added = mergeExtra(items, banners, {
      items: { '2': item('Extra name') },
      banners: [{ g: '301', s: '2026-12-16T18:00:00+08:00', e: '', up5: ['2'], up4: [] }],
    });
    expect(added).toEqual({ items: 0, banners: 0 });
    expect(items['2']).toEqual(item('Upstream name'));
    expect(banners).toHaveLength(1);
  });

  it('refuses a banner that names an unknown item', () => {
    expect(() => mergeExtra({}, [], { banners: [{ g: '302', s: '2026-12-16T06:00:00+08:00', e: '', up5: ['9'], up4: [] }] })).toThrow(/unknown items 9/);
  });

  it('ships a Genshin 7.3 phase 1 schedule whose ids all resolve', async () => {
    const { default: hk4e } = await import('../public/metadata/hk4e.json');
    const extra = (extraFile as { hk4e: { banners: Array<{ g: string; up5: string[]; up4: string[] }> } }).hk4e;
    for (const b of extra.banners) for (const id of [...b.up5, ...b.up4]) expect(hk4e.items).toHaveProperty(id);
    expect(extra.banners.map((b) => b.g).sort()).toEqual(['301', '302', '400']);
  });
});
