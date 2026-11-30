import { DEFAULT_GAMES, type GameDefinition } from './games';
import type { GachaRecord, GameId, ItemKind, MetaLang, PoolRule } from './types';

/**
 * Game metadata is deliberately *not* bundled with the site: it is served from
 * `/api/metadata/*` (Cloudflare KV, falling back to the static copy under /metadata/)
 * so new banners / characters can be published without redeploying.
 */
export interface MetaItem {
  /** Rarity on the 3/4/5 scale. */
  r: 3 | 4 | 5;
  t: ItemKind;
  n: Partial<Record<MetaLang, string>>;
  /** Icon thumbnail (Fandom wiki, 128px). Must be loaded without a Referer header. */
  i?: string;
  /** Full-body character art (Fandom wiki, transparent PNG, 1280px wide). Same Referer rule. */
  a?: string;
}

/** A character that has full-body art, for the share image background picker. */
export interface RosterEntry {
  id: string;
  rank: 3 | 4 | 5;
  name: string;
  icon?: string;
  art: string;
}

const WIKIA = 'https://static.wikia.nocookie.net/';

export interface MetaBanner {
  /** Raw gacha_type. */
  g: string;
  /** Start / end, RFC 3339 with offset (UTC+8 for official schedules). */
  s: string;
  e: string;
  up5: string[];
  up4: string[];
  /** Game version label, e.g. "6.7". */
  v?: string;
  /** Official (English) banner title, e.g. "Chanson of Many Waters" (Fandom wiki). */
  n?: string;
  /** Banner key art (Fandom wiki, 640 px). Must be loaded without a Referer header. */
  img?: string;
  /**
   * Star Rail's schedule lists concurrent event banners as one entry: one item per wiki banner,
   * with the featured 5★ it runs. `bannerInfo` splits the entry along these.
   */
  parts?: MetaBannerPart[];
}

export interface MetaBannerPart {
  n: string;
  img?: string;
  up5: string[];
}

/** Split a combined schedule entry into its wiki banners, keeping only `id`'s banner if it is featured. */
function splitParts(b: MetaBanner, id: string | undefined): MetaBanner[] {
  const { parts, n: _n, img: _img, ...rest } = b;
  if (!parts?.length) return [b];
  const part = (p: Partial<MetaBannerPart> & { up5: string[] }): MetaBanner => ({
    ...rest,
    ...(p.n ? { n: p.n } : {}),
    ...(p.img ? { img: p.img } : {}),
    up5: p.up5,
  });
  const own = id ? parts.find((p) => p.up5.includes(id)) : undefined;
  if (own) return [part(own)];
  if (id && b.up5.includes(id)) return [part({ up5: [id] })];
  const covered = new Set(parts.flatMap((p) => p.up5));
  const uncovered = b.up5.filter((x) => !covered.has(x));
  return [...parts.map(part), ...(uncovered.length ? [part({ up5: uncovered })] : [])];
}

/** Banner art URL, only from the wiki image host the CSP allows. */
export function bannerImage(b: Pick<MetaBanner, 'img'>): string | undefined {
  return b.img && b.img.startsWith(WIKIA) ? b.img : undefined;
}

export interface GameMetadata {
  schema: 1;
  game: GameId;
  updatedAt: string;
  items: Record<string, MetaItem>;
  banners: MetaBanner[];
  /** Optional rule overrides so pity / rate tuning can be hot-updated too. */
  pools?: PoolRule[];
}

export interface MetadataManifest {
  schema: 1;
  updatedAt: string;
  games: Partial<Record<GameId, { file: string; hash: string; updatedAt: string }>>;
}

const BANNER_EDGE_TOLERANCE_MS = 12 * 3600 * 1000;

interface ParsedBanner extends MetaBanner {
  start: number;
  end: number;
}

function normName(s: string): string {
  return s.trim().toLowerCase().replace(/[\s'’"“”\-_•·.()[\]「」]+/g, '');
}

/** Runtime index built from one game's metadata. */
export class MetadataIndex {
  readonly game: GameId;
  readonly definition: GameDefinition;
  private readonly items: Record<string, MetaItem>;
  private readonly banners: Map<string, ParsedBanner[]>;
  private readonly nameIndex = new Map<string, string>();
  private readonly normNameIndex = new Map<string, string>();
  readonly lastBannerEnd: number;

  constructor(game: GameId, meta?: GameMetadata) {
    this.game = game;
    const base = DEFAULT_GAMES[game];
    this.definition = meta?.pools?.length ? { ...base, pools: meta.pools } : base;
    this.items = meta?.items ?? {};
    this.banners = new Map();
    let lastEnd = 0;
    for (const b of meta?.banners ?? []) {
      const parsed: ParsedBanner = { ...b, start: Date.parse(b.s), end: Date.parse(b.e) };
      if (Number.isNaN(parsed.start) || Number.isNaN(parsed.end)) continue;
      const list = this.banners.get(b.g) ?? [];
      list.push(parsed);
      this.banners.set(b.g, list);
      // Permanent banners end in 9999; they don't tell us how fresh the schedule is.
      if (b.up5.length && parsed.end < 253402300799000) lastEnd = Math.max(lastEnd, parsed.end);
    }
    for (const list of this.banners.values()) list.sort((a, b) => a.start - b.start);
    this.lastBannerEnd = lastEnd;
    for (const [id, item] of Object.entries(this.items)) {
      for (const name of Object.values(item.n)) {
        if (!name) continue;
        if (!this.nameIndex.has(name)) this.nameIndex.set(name, id);
        const nk = normName(name);
        if (nk && !this.normNameIndex.has(nk)) this.normNameIndex.set(nk, id);
      }
    }
  }

  get hasData(): boolean {
    return Object.keys(this.items).length > 0;
  }

  item(itemId: string): MetaItem | undefined {
    return this.items[itemId];
  }

  /** Genshin's API historically omits item_id; UIGF v4 requires it, so look it up by name. */
  itemIdByName(name: string): string | undefined {
    if (!name) return undefined;
    return this.nameIndex.get(name) ?? this.normNameIndex.get(normName(name));
  }

  /** Resolve itemId from record.itemId or fallback to record.name (for records saved before a metadata update). */
  resolveItemId(record: Pick<GachaRecord, 'itemId'> & { name?: string }): string {
    if (record.itemId && this.items[record.itemId]) return record.itemId;
    if (record.name) {
      const byName = this.itemIdByName(record.name);
      if (byName) return byName;
    }
    return record.itemId;
  }

  iconUrl(itemId: string, name?: string): string | undefined {
    const id = (itemId && this.items[itemId] ? itemId : undefined) ?? (name ? this.itemIdByName(name) : undefined);
    const url = id ? this.items[id]?.i : undefined;
    return url && url.startsWith(WIKIA) ? url : undefined;
  }

  artUrl(itemId: string): string | undefined {
    const url = this.items[itemId]?.a;
    return url && url.startsWith(WIKIA) ? url : undefined;
  }

  /**
   * Every character of the game that has full-body art — the whole roster, not just what the
   * player owns — 5★ first, then newest release first (ids grow with each release).
   */
  roster(lang: MetaLang): RosterEntry[] {
    const out: RosterEntry[] = [];
    for (const [id, item] of Object.entries(this.items)) {
      const art = item.t === 'character' ? this.artUrl(id) : undefined;
      if (!art) continue;
      out.push({ id, rank: item.r, name: item.n[lang] || item.n.en || id, icon: this.iconUrl(id), art });
    }
    return out.sort((a, b) => b.rank - a.rank || b.id.length - a.id.length || (a.id < b.id ? 1 : a.id > b.id ? -1 : 0));
  }

  displayName(record: Pick<GachaRecord, 'itemId' | 'name'>, lang: MetaLang): string {
    const id = this.resolveItemId(record);
    const item = id ? this.items[id] : undefined;
    return item?.n[lang] || item?.n.en || record.name || (record.itemId ? `#${record.itemId}` : '?');
  }

  /**
   * Was this 5★ (or 4★) the featured item of the banner it was pulled from?
   * Returns `undefined` when the banner schedule doesn't cover the pull (metadata outdated).
   */
  isFeatured(record: GachaRecord, timezone: number): boolean | undefined {
    const list = this.candidateBanners(record);
    if (!list.length) return undefined;
    const id = this.resolveItemId(record);
    const at = recordEpoch(record.time, timezone);
    const key = record.rank === 5 ? 'up5' : 'up4';
    const exact = list.filter((b) => at >= b.start && at <= b.end);
    if (id && exact.some((b) => b[key].includes(id))) return true;
    // Global servers start second-half banners at 18:00 *server* time, while the schedule is
    // stored in UTC+8, so allow neighbouring banners near a boundary.
    const near = list.filter(
      (b) => at >= b.start - BANNER_EDGE_TOLERANCE_MS && at <= b.end + BANNER_EDGE_TOLERANCE_MS,
    );
    if (id && near.some((b) => b[key].includes(id))) return true;
    if (exact.length || near.length) {
      const featuredKnown = [...exact, ...near].some((b) => b[key].length > 0);
      return featuredKnown ? false : undefined;
    }
    return undefined;
  }

  /**
   * Banners that were running when this pull was made (both Genshin character banners when
   * they ran together). Falls back to banners within the edge tolerance.
   */
  bannersAt(record: GachaRecord, timezone: number): MetaBanner[] {
    const list = this.candidateBanners(record);
    const at = recordEpoch(record.time, timezone);
    const exact = list.filter((b) => at >= b.start && at <= b.end);
    if (exact.length) return exact;
    return list.filter((b) => at >= b.start - BANNER_EDGE_TOLERANCE_MS && at <= b.end + BANNER_EDGE_TOLERANCE_MS);
  }

  /** Display attribution only; never change the shared-pity rate-up calculation. */
  /**
   * @param opts.trustType the record's 301/400 split is reliable. API pulls always are; a
   *   spreadsheet is when it tags Wish 2 (paimon.moe's "Part" column) — callers pass true when
   *   the account holds any 400 pull.
   */
  bannerInfo(
    record: GachaRecord,
    timezone: number,
    opts: { trustType?: boolean } = {},
  ): { banners: MetaBanner[]; approximate: boolean; concurrent: boolean } {
    const at = recordEpoch(record.time, timezone);
    const all = this.candidateBanners(record);
    const near = all.filter(b => at >= b.start - BANNER_EDGE_TOLERANCE_MS && at <= b.end + BANNER_EDGE_TOLERANCE_MS);
    const id = this.resolveItemId(record);
    // A featured 5★ is stronger evidence than the nominal UTC+8 boundary.
    const featured = record.rank === 5 ? near.filter(b => b.up5.includes(id)) : [];
    let candidates = featured.length ? featured : near;
    const trustType = opts.trustType ?? record.source !== 'excel';
    if (!featured.length && trustType && this.game === 'hk4e') {
      candidates = candidates.filter(b => b.g === record.gachaType);
    }
    // Outside Asia the schedule may be shifted. Keep neighbouring possibilities for losses.
    const exact = candidates.filter(b => at >= b.start && at <= b.end);
    if (timezone === 8 && exact.length) candidates = exact;
    const won = featured.length ? id : undefined;
    const banners = candidates.flatMap(({ start: _s, end: _e, ...b }) => splitParts(b, won));
    const approximate = candidates.some(b => at < b.start || at > b.end);
    // HSR / ZZZ metadata combines simultaneous event banners in a single up5 list.
    const combined = this.game !== 'hk4e' && banners.some(b => b.up5.length > 1 && !b.n);
    return { banners, approximate, concurrent: banners.length > 1 || (combined && !featured.length) };
  }

  private candidateBanners(record: GachaRecord): ParsedBanner[] {
    // Genshin's two concurrent character banners (301 / 400) share one pity pool, and
    // spreadsheet exports (paimon.moe) merge them; a lost 50/50 always yields a standard
    // character, which is never featured on either, so checking both is safe.
    const types =
      this.game === 'hk4e' && (record.gachaType === '301' || record.gachaType === '400') ? ['301', '400'] : [record.gachaType];
    return types.flatMap((g) => this.banners.get(g) ?? []);
  }
}

/** Convert a server-local "YYYY-MM-DD HH:mm:ss" into epoch ms using the account timezone. */
export function recordEpoch(time: string, timezone: number): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})/.exec(time);
  if (!m) return Number.NaN;
  const [, y, mo, d, h, mi, s] = m.map(Number) as unknown as number[];
  return Date.UTC(y!, mo! - 1, d!, h!, mi!, s!) - timezone * 3600 * 1000;
}

// ---------------------------------------------------------------------------------------------
// Loading with a versioned local cache (localStorage) so repeat visits work offline and
// don't re-download unchanged files.

const CACHE_PREFIX = 'pc.meta.';

/** KV-backed API first, then the static copy (also what `npm run dev` serves). */
function metadataBases(): string[] {
  const configured = (import.meta.env?.VITE_METADATA_BASE as string | undefined)?.trim();
  return configured ? [configured.replace(/\/$/, '')] : ['/api/metadata', '/metadata'];
}

async function fetchJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return (await res.json()) as T;
}

function readCache(game: GameId): { hash: string; data: GameMetadata } | undefined {
  try {
    const raw = localStorage.getItem(CACHE_PREFIX + game);
    return raw ? JSON.parse(raw) : undefined;
  } catch {
    return undefined;
  }
}

function writeCache(game: GameId, hash: string, data: GameMetadata): void {
  try {
    localStorage.setItem(CACHE_PREFIX + game, JSON.stringify({ hash, data }));
  } catch {
    // Quota exceeded or storage disabled: metadata will simply be re-downloaded next time.
  }
}

export async function loadMetadata(game: GameId): Promise<MetadataIndex> {
  const cached = readCache(game);
  for (const base of metadataBases()) {
    try {
      const manifest = await fetchJson<MetadataManifest>(`${base}/manifest.json`);
      const entry = manifest.games[game];
      if (!entry) break;
      if (cached && cached.hash === entry.hash) return new MetadataIndex(game, cached.data);
      const data = await fetchJson<GameMetadata>(`${base}/${entry.file}?v=${entry.hash}`);
      writeCache(game, entry.hash, data);
      return new MetadataIndex(game, data);
    } catch (err) {
      console.warn(`[metadata] ${base} unavailable`, err);
    }
  }
  return new MetadataIndex(game, cached?.data);
}
