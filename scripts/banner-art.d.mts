export interface BannerListEntry {
  /** Wiki page title, "{Name}/{YYYY-MM-DD}" (plus " 1" / " 2" for paired banners). */
  title: string;
  name: string;
  date: string;
  /** 640 px key art; missing while the wiki has no image uploaded. */
  image?: string;
}
export interface BannerPage {
  start?: string;
  end?: string;
  five: string[];
  wish2: boolean;
}
export type BannerRow = BannerListEntry & BannerPage;
export interface BannerPart {
  n: string;
  img?: string;
  up5: string[];
}
export function parseBannerList(html: string): BannerListEntry[];
export function parseBannerPage(wikitext: string): BannerPage;
export function matchBannerArt(
  banners: Array<{ g: string; s: string; up5: string[]; n?: string; img?: string; parts?: BannerPart[] }>,
  items: Record<string, { n: { en?: string } }>,
  rows: BannerRow[],
): number;
