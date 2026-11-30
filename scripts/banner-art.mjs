/**
 * Banner names and key art from the Fandom wikis, matched onto the schedule.
 *
 * 1. The list page (Genshin "Wish/List", Star Rail "Warp/List") gives every banner's page title
 *    ("{Name}/{YYYY-MM-DD}") and key art.
 * 2. Each banner page's infobox and "Wish Pool" / "Warp Pool" block give the exact start / end
 *    (UTC+8), the featured 5★ (`*_5_F`) and, for Genshin, whether it is the second character
 *    banner ("Character Event-2", gacha_type 400).
 * 3. A schedule entry takes the wiki banner with the same start date and featured 5★.
 *
 * Kept separate from build-metadata.mjs so tests can import it.
 */
const BANNER_IMAGE_WIDTH = 640;

const decode = (s) =>
  s
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/%21/g, '!')
    .replace(/%27/g, "'")
    .replace(/%2C/g, ',');

/**
 * Banner page titles and art from a rendered list page. Titles are "{Name}/{YYYY-MM-DD}", with a
 * " 1" / " 2" suffix when one name runs twice on a day (Star Rail's paired light cone banners).
 * A banner whose art is not uploaded yet keeps its title with no image.
 */
export function parseBannerList(html) {
  const out = new Map();
  const add = (rawName, date, suffix, src) => {
    const name = decode(rawName);
    const title = `${name}/${date}${suffix}`;
    const prev = out.get(title);
    if (prev?.image || (prev && !src)) return;
    out.set(title, {
      title,
      name,
      date,
      image: src ? decode(src).replace(/\/scale-to-width-down\/\d+/, `/scale-to-width-down/${BANNER_IMAGE_WIDTH}`) : undefined,
    });
  };
  const TITLE = String.raw`<a href="\/wiki\/[^"]+" title="([^"]+)\/(\d{4}-\d\d-\d\d)((?: \d+)?)">`;
  for (const m of html.matchAll(new RegExp(`${TITLE}<img ([^>]+)>`, 'g'))) {
    const attrs = m[4];
    if (!/data-image-key="[^"]+_\d{4}-\d\d-\d\d/.test(attrs)) continue;
    const src = /data-src="(https:[^"]+)"/.exec(attrs)?.[1] ?? /(?:^|\s)src="(https:[^"]+)"/.exec(attrs)?.[1];
    if (src) add(m[1], m[2], m[3], src);
  }
  // Caption links: every banner has one, including those whose image is still missing.
  for (const m of html.matchAll(new RegExp(`${TITLE}[^<]+</a>`, 'g'))) add(m[1], m[2], m[3], undefined);
  return [...out.values()];
}

/** Start, end, featured 5★ and the Wish-2 flag from a banner page's wikitext. */
export function parseBannerPage(wikitext) {
  const field = (name) => new RegExp(`\\|\\s*${name}\\s*=\\s*([^\\n|}]*)`).exec(wikitext)?.[1]?.trim();
  const collect = (re) => {
    const out = [];
    for (const m of wikitext.matchAll(re)) for (const n of m[1].split(';')) if (n.trim()) out.push(n.trim());
    return out;
  };
  let five = collect(/\|\s*\w+_5_F\s*=\s*([^\n|}]+)/g);
  // Chronicled wishes feature no rate-up 5★: every selectable 5★ is listed as character_5 / weapon_5.
  if (!five.length) five = collect(/\|\s*(?:character|weapon|light_cone)_5\s*=\s*([^\n|}]+)/g);
  return {
    start: field('time_start'),
    end: field('time_end'),
    five,
    wish2: /Character Event-2|Character Event Wish-2/.test(wikitext),
  };
}

const setImage = (o, img) => {
  if (img) o.img = img;
  else delete o.img;
  return o;
};
const dayDiff = (a, b) => Math.abs(Date.parse(`${a.slice(0, 10)}T00:00:00Z`) - Date.parse(`${b.slice(0, 10)}T00:00:00Z`)) / 86400000;
const norm = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '');

/**
 * Attach wiki art to schedule entries. `rows`: { name, start, five[], image?, wish2 }.
 * An entry whose featured 5★ come from several concurrent wiki banners (Star Rail lists them as
 * one schedule entry) gets one `parts` item per banner instead of a single image.
 */
export function matchBannerArt(banners, items, rows) {
  let matched = 0;
  for (const b of banners) {
    if (!b.up5.length) continue;
    const want = b.up5.map((id) => ({ id, en: norm(items[id]?.n.en ?? '') })).filter((x) => x.en);
    const scored = [];
    for (const r of rows) {
      if (!r.start || dayDiff(r.start, b.s) > 1) continue;
      const five = r.five.map(norm);
      const hits = want.filter((w) => five.includes(w.en));
      if (!hits.length) continue;
      // Genshin: the second character banner is gacha_type 400.
      const typeBonus = b.g === '400' ? (r.wish2 ? 1 : -1) : b.g === '301' ? (r.wish2 ? -1 : 1) : 0;
      const score = hits.length * 10 - Math.abs(r.five.length - want.length) + typeBonus + (r.image ? 0.5 : 0);
      scored.push({ r, hits, score });
    }
    if (!scored.length) continue;
    scored.sort((x, y) => y.score - x.score);
    const best = scored[0];
    if (best.hits.length === want.length || want.length === 1) {
      b.n = best.r.name;
      setImage(b, best.r.image);
      delete b.parts;
    } else {
      // Several concurrent banners share this entry: keep each with the 5★ it features.
      const seen = new Set();
      b.parts = scored
        .filter((s) => (seen.has(s.r.title ?? s.r.name) ? false : seen.add(s.r.title ?? s.r.name)))
        .map((s) => setImage({ n: s.r.name, up5: s.hits.map((h) => h.id) }, s.r.image));
      setImage(b, b.parts.find((p) => p.img)?.img);
      delete b.n;
    }
    matched++;
  }
  return matched;
}
