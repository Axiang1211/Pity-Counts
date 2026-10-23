import type { MetadataIndex } from '../core/metadata';
import type { GachaRecord, MetaLang } from '../core/types';
import { t } from '../i18n';

/** Schedules use UP names as labels; official banner titles are not in the metadata. */
export function BannerInfo({ record, meta, lang, timezone }: {
  record: GachaRecord; meta: MetadataIndex; lang: MetaLang; timezone: number;
}) {
  const info = meta.bannerInfo(record, timezone);
  const rule = meta.definition.pools.find(p => p.gachaTypes.includes(record.gachaType));
  if (!info.banners.length) return <span class="muted small">{rule?.featuredRate === undefined && rule ? t(rule.nameKey) : t('banner.unavailable')}</span>;
  return <div class="banner-info">
    <span class="muted small">{t(info.concurrent ? 'banner.concurrent' : 'banner.label')}{info.approximate ? ` · ${t('banner.approximate')}` : ''}</span>
    {info.banners.map(b => {
      const id = meta.resolveItemId(record);
      const ids = meta.game !== 'hk4e' && record.rank === 5 && b.up5.includes(id) ? [id] : b.up5;
      return <div key={`${b.g}:${b.s}:${b.up5.join(',')}`}>
        <strong>{ids.map(itemId => meta.displayName({ itemId, name: '' }, lang)).join(' / ')}</strong>
        <span class="banner-period muted small">{b.v ? `v${b.v} · ` : ''}{b.s.slice(0, 10)} – {b.e.slice(0, 10)}</span>
      </div>;
    })}
  </div>;
}
