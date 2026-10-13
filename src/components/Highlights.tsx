import type { Highlight } from '../core/highlights';
import type { MetadataIndex } from '../core/metadata';
import { metaLang, t, useLocale } from '../i18n';
import { ItemIcon } from './ItemIcon';

export function Highlights({ items, meta }: { items: Highlight[]; meta: MetadataIndex }) {
  const lang = metaLang(useLocale());
  if (!items.length) return null;
  return (
    <section class="card" aria-labelledby="hl-title">
      <h2 id="hl-title" class="card-title">{t('highlight.title')}</h2>
      <ul class="highlight-list">
        {items.slice(0, 12).map((h, i) =>
          h.type === 'double-gold' ? (
            <li key={i}>
              <span class="tag tag-won">{t('highlight.double')}</span>
              {h.records.map((r) => (
                <ItemIcon key={r.id} record={r} meta={meta} name={meta.displayName(r, lang)} size={24} />
              ))}
              {h.records.map((r) => meta.displayName(r, lang)).join(' + ')}
              <span class="muted small"> · {h.time.slice(0, 10)}</span>
            </li>
          ) : (
            <li key={i}>
              <span class="tag tag-guaranteed">{t('highlight.early', { n: h.pity })}</span>
              <ItemIcon record={h.record} meta={meta} name={meta.displayName(h.record, lang)} size={24} />
              {meta.displayName(h.record, lang)}
              <span class="muted small"> · {h.record.time.slice(0, 10)}</span>
            </li>
          ),
        )}
      </ul>
    </section>
  );
}
