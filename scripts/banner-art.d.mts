export interface WishRow {
  name: string;
  start: string;
  end: string;
  five: string[];
  image: string;
}
export function parseWishHistory(html: string): WishRow[];
export function matchBannerArt(
  banners: Array<{ g: string; s: string; up5: string[]; n?: string; img?: string }>,
  items: Record<string, { n: { en?: string } }>,
  rows: WishRow[],
): number;
