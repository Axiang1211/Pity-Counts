import type { Highlight } from '../core/highlights';
import type { MetadataIndex } from '../core/metadata';
import { metaLang, t, useLocale } from '../i18n';
import { ItemIcon } from './ItemIcon';

export function Highlights({ items, meta }: { items: Highlight[]; meta: MetadataIndex }) {
  const lang = metaLang(useLocale());
  if (!items.length) return null;
  return (
    <section class="card highlights-card" aria-labelledby="hl-title">
      <h2 id="hl-title" class="card-title">{t('highlight.title')}</h2>
      <ul class="highlight-list">
        {items.slice(0, 12).map((h, i) =>
          h.type === 'double-gold' ? (
            <li key={i} class="track-row">
              <span class="prefix-star icon-optical-star" aria-hidden="true">★</span>
              <span class="track-index">{String(i + 1).padStart(2, '0')}</span>
              <div class="track-main">
                <span class="tag tag-won">{t('highlight.double')}</span>
                {h.records.map((r) => (
                  <ItemIcon key={r.id} record={r} meta={meta} name={meta.displayName(r, lang)} size={24} />
                ))}
                <span>{h.records.map((r) => meta.displayName(r, lang)).join(' + ')}</span>
              </div>
              <span class="muted small track-date">{h.time.slice(0, 10)}</span>
            </li>
          ) : (
            <li key={i} class="track-row">
              <span class="prefix-star icon-optical-star" aria-hidden="true">★</span>
              <span class="track-index">{String(i + 1).padStart(2, '0')}</span>
              <div class="track-main">
                <span class="tag tag-guaranteed">{t('highlight.early', { n: h.pity })}</span>
                <ItemIcon record={h.record} meta={meta} name={meta.displayName(h.record, lang)} size={24} />
                <span>{meta.displayName(h.record, lang)}</span>
              </div>
              <span class="muted small track-date">{h.record.time.slice(0, 10)}</span>
            </li>
          ),
        )}
      </ul>
    </section>
  );
}
