/**
 * Banner names and key art from the Genshin Fandom wiki's "Wish/History" page (rendered HTML).
 * Kept separate from build-metadata.mjs so tests can import it.
 */
const BANNER_IMAGE_WIDTH = 640;

/** Parse the rendered history tables into { name, start, end, five[], image }. */
export function parseWishHistory(html) {
  const rows = [];
  for (const tr of html.split(/<tr>/).slice(1)) {
    // The first images on the page load eagerly (src=…), the rest lazily (data-src=…).
    const tag = /<img [^>]*data-image-key="[^"]+?_\d{4}-\d\d-\d\d[^"]*\.(?:png|jpg|webp)"[^>]*>/i.exec(tr)?.[0];
    const src = tag && (/data-src="(https:[^"]+)"/.exec(tag)?.[1] ?? /\ssrc="(https:[^"]+)"/.exec(tag)?.[1]);
    const title = /<a href="\/wiki\/[^"]+" title="([^"/]+)\/(\d{4}-\d\d-\d\d)"/.exec(tr);
    const when = /data-sort-value="(\d{4}-\d\d-\d\d \d\d:\d\d:\d\d)(\d{4}-\d\d-\d\d \d\d:\d\d:\d\d)"/.exec(tr);
    if (!src || !title || !when) continue;
    const five = [];
    for (const m of tr.matchAll(/card-quality-(\d)[\s\S]*?<span class="card-caption">\s*<a [^>]*title="([^"]+)"/g)) {
      if (m[1] === '5') five.push(m[2].replace(/&#39;/g, "'").replace(/&amp;/g, '&'));
    }
    rows.push({
      name: title[1].replace(/&#39;/g, "'").replace(/&amp;/g, '&'),
      start: when[2],
      end: when[1],
      five,
      image: src.replace(/&amp;/g, '&').replace(/\/scale-to-width-down\/\d+/, `/scale-to-width-down/${BANNER_IMAGE_WIDTH}`),
    });
  }
  return rows;
}

const dayDiff = (a, b) => Math.abs(Date.parse(`${a.slice(0, 10)}T00:00:00Z`) - Date.parse(`${b.slice(0, 10)}T00:00:00Z`)) / 86400000;

export function matchBannerArt(banners, items, rows) {
  let matched = 0;
  for (const b of banners) {
    if (!b.up5.length) continue;
    const want = b.up5.map((id) => items[id]?.n.en).filter(Boolean);
    let best;
    let bestScore = 0;
    for (const r of rows) {
      if (dayDiff(r.start, b.s) > 1) continue;
      const overlap = want.filter((n) => r.five.includes(n)).length;
      // Exact featured set beats a partial one (a rerun shares one 5★ with its twin banner).
      const score = overlap ? overlap * 10 - Math.abs(r.five.length - want.length) : 0;
      if (score > bestScore) [best, bestScore] = [r, score];
    }
    if (best) {
      b.n = best.name;
      b.img = best.image;
      matched++;
    }
  }
  return matched;
}

