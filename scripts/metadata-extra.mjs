/**
 * Fill gaps in the upstream metadata from scripts/metadata-extra.json (new versions that
 * HoYo.Gacha has not published yet). Upstream always wins: an extra item is added only when its
 * id is missing, and an extra banner only when upstream has no banner of the same type starting
 * on the same day. Kept separate from build-metadata.mjs so tests can import it.
 */
const day = (iso) => iso.slice(0, 10);

/** Mutates `items` / `banners` in place; returns how many extra items and banners were used. */
export function mergeExtra(items, banners, extra) {
  let addedItems = 0;
  let addedBanners = 0;
  for (const [id, item] of Object.entries(extra?.items ?? {})) {
    if (items[id]) continue;
    items[id] = structuredClone(item);
    addedItems++;
  }
  const taken = new Set(banners.map((b) => `${b.g}|${day(b.s)}`));
  for (const b of extra?.banners ?? []) {
    if (taken.has(`${b.g}|${day(b.s)}`)) continue;
    const missing = [...b.up5, ...b.up4].filter((id) => !items[id]);
    if (missing.length) throw new Error(`metadata-extra: banner ${b.g} ${b.s} names unknown items ${missing.join(', ')}`);
    banners.push(structuredClone(b));
    taken.add(`${b.g}|${day(b.s)}`);
    addedBanners++;
  }
  if (addedBanners) banners.sort((a, b) => Date.parse(a.s) - Date.parse(b.s) || a.g.localeCompare(b.g));
  return { items: addedItems, banners: addedBanners };
}
