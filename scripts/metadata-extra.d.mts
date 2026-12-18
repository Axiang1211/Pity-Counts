export interface ExtraBanner {
  g: string;
  s: string;
  e: string;
  up5: string[];
  up4: string[];
  v?: string;
}
export interface ExtraMetadata {
  items?: Record<string, { r: number; t: string; n: Record<string, string> }>;
  banners?: ExtraBanner[];
}
export function mergeExtra(
  items: Record<string, unknown>,
  banners: Array<{ g: string; s: string }>,
  extra: ExtraMetadata | undefined,
): { items: number; banners: number };
