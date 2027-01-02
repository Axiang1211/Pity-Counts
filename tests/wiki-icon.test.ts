import { describe, expect, it } from 'vitest';
import { iconSources, isPlaceholderTile } from '../src/core/wikiIcon';

describe('character avatar recovery', () => {
  const base = 'https://static.wikia.nocookie.net/gensin-impact/images/';
  const original = base + '2/2d/Danica_Icon.png/revision/latest';
  const thumb = original + '/scale-to-width-down/128?cb=20260923060858';
  const art = base + 'd/de/Character_Danica_Full_Wish.png/revision/latest';

  it('retries a thumbnail using the current original before falling back to smaller art', () => {
    expect(iconSources(thumb, art + '/scale-to-width-down/1280?cb=2')).toEqual([
      thumb, original, art + '/scale-to-width-down/128?cb=2',
    ]);
  });

  it('bounds retries and never needs the full resolution wish art', () => {
    expect(iconSources(original)).toEqual([original]);
    expect(iconSources(undefined, art + '?cb=3')).toEqual([art + '/scale-to-width-down/128?cb=3']);
    expect(iconSources()).toEqual([]);
  });

  it('distinguishes a pale missing-image tile from coloured or transparent artwork', () => {
    const tile = [238, 238, 238, 255, 206, 206, 206, 255];
    expect(isPlaceholderTile(new Uint8ClampedArray(tile))).toBe(true);
    expect(isPlaceholderTile(new Uint8ClampedArray([...tile, 220, 200, 170, 255]))).toBe(false);
    expect(isPlaceholderTile(new Uint8ClampedArray([...tile, 0, 0, 0, 0]))).toBe(false);
    expect(isPlaceholderTile(new Uint8ClampedArray([...tile, 40, 40, 40, 255]))).toBe(false);
  });
});
