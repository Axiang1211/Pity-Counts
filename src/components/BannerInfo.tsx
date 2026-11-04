import { bannerImage, type MetaBanner, type MetadataIndex } from '../core/metadata';
import type { Account, GachaRecord, MetaLang } from '../core/types';
import { t } from '../i18n';
import { useStore } from '../state/store';

/** Whether an account's 301/400 split can be trusted: any Wish-2 pull means the source tagged them. */
const tagsWish2 = new WeakMap<Account, boolean>();
function wish2Tagged(account: Account | undefined): boolean {
  if (!account) return false;
  let v = tagsWish2.get(account);
  if (v === undefined) {
    v = account.records.some((r) => r.gachaType === '400');
    tagsWish2.set(account, v);
  }
  return v;
}

function BannerArt({ banner, label }: { banner: MetaBanner; label: string }) {
  const src = bannerImage(banner);
  if (!src) return null;
  return (
    <img
      class="banner-art"
      // Fandom rejects hotlinks that carry a Referer; set the policy before src.
      referrerpolicy="no-referrer"
      src={src}
      alt={banner.n ?? label}
      title={banner.n ?? label}
      loading="lazy"
      decoding="async"
      width="320"
      height="180"
    />
  );
}

/** The banner a pull was made on: key art, official title, featured items and period. */
export function BannerInfo({ record, meta, lang, timezone }: { record: GachaRecord; meta: MetadataIndex; lang: MetaLang; timezone: number }) {
  const account = useStore((s) => s.accounts.find((a) => a.game === meta.game && a.uid === record.uid));
  const trustType = record.source === 'excel' ? wish2Tagged(account) : undefined;
  const info = meta.bannerInfo(record, timezone, { trustType });
  const rule = meta.definition.pools.find((p) => p.gachaTypes.includes(record.gachaType));
  if (!info.banners.length) {
    return <span class="muted small">{rule?.featuredRate === undefined && rule ? t(rule.nameKey) : t('banner.unavailable')}</span>;
  }
  return (
    <div class={`banner-info ${info.banners.length > 1 ? 'is-concurrent' : ''}`}>
      {(info.concurrent || info.approximate) && (
        <span class="muted small">
          {t(info.concurrent ? 'banner.concurrent' : 'banner.label')}
          {info.approximate ? ` · ${t('banner.approximate')}` : ''}
        </span>
      )}
      <div class="banner-list">
        {info.banners.map((b) => {
          const id = meta.resolveItemId(record);
          const ids = meta.game !== 'hk4e' && record.rank === 5 && b.up5.includes(id) ? [id] : b.up5;
          const featured = ids.map((itemId) => meta.displayName({ itemId, name: '' }, lang)).join(' / ');
          return (
            <figure key={`${b.g}:${b.s}:${b.up5.join(',')}`} class="banner-card">
              <BannerArt banner={b} label={featured} />
              <figcaption>
                {b.n && <span class="banner-title">{b.n}</span>}
                <strong>{featured}</strong>
                <span class="banner-period muted small">
                  {b.v ? `v${b.v} · ` : ''}
                  {b.s.slice(0, 10)} – {b.e.slice(0, 10)}
                </span>
              </figcaption>
            </figure>
          );
        })}
      </div>
    </div>
  );
}
