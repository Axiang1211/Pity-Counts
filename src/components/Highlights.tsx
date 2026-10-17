import { useRef, useState } from 'preact/hooks';
import type { Highlight } from '../core/highlights';
import type { MetadataIndex } from '../core/metadata';
import { metaLang, t, useLocale } from '../i18n';
import { ItemIcon } from './ItemIcon';

const VISIBLE_TOP = 3;

function HighlightRow({ h, index, meta, lang }: { h: Highlight; index: number; meta: MetadataIndex; lang: ReturnType<typeof metaLang> }) {
  if (h.type === 'double-gold') {
    return (
      <li class="track-row hl-aligned-row">
        <span class="prefix-star icon-optical-star" aria-hidden="true">★</span>
        <span class="track-index">{String(index + 1).padStart(2, '0')}</span>
        <span class="tag tag-won hl-tag-col">{t('highlight.double')}</span>
        <div class="hl-icon-stack" aria-hidden="true">
          {h.records.slice(0, 2).map((r, idx) => (
            <span key={r.id} class={`hl-stack-avatar ${idx > 0 ? 'is-overlap' : ''}`}>
              <ItemIcon record={r} meta={meta} name={meta.displayName(r, lang)} size={24} />
            </span>
          ))}
        </div>
        <span class="hl-item-name">{h.records.map((r) => meta.displayName(r, lang)).join(' + ')}</span>
        <span class="muted small track-date">{h.time.slice(0, 10)}</span>
      </li>
    );
  }
  return (
    <li class="track-row hl-aligned-row">
      <span class="prefix-star icon-optical-star" aria-hidden="true">★</span>
      <span class="track-index">{String(index + 1).padStart(2, '0')}</span>
      <span class="tag tag-guaranteed hl-tag-col">{t('highlight.early', { n: h.pity })}</span>
      <div class="hl-icon-stack" aria-hidden="true">
        <span class="hl-stack-avatar">
          <ItemIcon record={h.record} meta={meta} name={meta.displayName(h.record, lang)} size={24} />
        </span>
      </div>
      <span class="hl-item-name">{meta.displayName(h.record, lang)}</span>
      <span class="muted small track-date">{h.record.time.slice(0, 10)}</span>
    </li>
  );
}

export function Highlights({ items, meta }: { items: Highlight[]; meta: MetadataIndex }) {
  const lang = metaLang(useLocale());
  const [stackOpen, setStackOpen] = useState(false);
  const cardRef = useRef<HTMLElement>(null);
  const glowRef = useRef<HTMLDivElement>(null);

  if (!items.length) return null;

  const topItems = items.slice(0, VISIBLE_TOP);
  const stackedItems = items.slice(VISIBLE_TOP);
  const previewRecords = stackedItems
    .flatMap((h) => (h.type === 'double-gold' ? h.records : [h.record]))
    .slice(0, 5);

  const onPointerMove = (e: PointerEvent) => {
    const card = cardRef.current;
    const glow = glowRef.current;
    if (!card || !glow) return;
    const rect = card.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const rotateY = ((x / rect.width) - 0.5) * 6;
    const rotateX = (0.5 - (y / rect.height)) * 6;
    card.style.transform = `perspective(700px) rotateX(${rotateX.toFixed(2)}deg) rotateY(${rotateY.toFixed(2)}deg) scale(0.995)`;
    glow.style.opacity = '1';
    glow.style.background = `radial-gradient(240px circle at ${x}px ${y}px, rgba(229, 169, 60, 0.2), transparent 70%)`;
  };

  const onPointerLeave = () => {
    const card = cardRef.current;
    const glow = glowRef.current;
    if (card) card.style.transform = '';
    if (glow) glow.style.opacity = '0';
  };

  return (
    <div class={`highlights-shell ${stackOpen ? 'is-open' : ''}`}>
      <section
        ref={cardRef}
        class="card highlights-card hero-main-card press-tilt-card"
        aria-labelledby="hl-title"
        onPointerMove={onPointerMove}
        onPointerLeave={onPointerLeave}
      >
        <div ref={glowRef} class="glow-layer" aria-hidden="true" />
        <div class="hl-header-row">
          <h2 id="hl-title" class="card-title">{t('highlight.title')}</h2>
          <span class="chip-badge">{items.length}</span>
        </div>
        <ul class="highlight-list">
          {topItems.map((h, i) => (
            <HighlightRow key={i} h={h} index={i} meta={meta} lang={lang} />
          ))}
        </ul>
      </section>

      {stackedItems.length > 0 && (
        <div class={`card-tray hl-stack-tray ${stackOpen ? 'is-open' : ''}`}>
          <button
            type="button"
            class="card-tray-trigger hl-stack-trigger"
            aria-expanded={stackOpen}
            onClick={() => setStackOpen(!stackOpen)}
          >
            <div class="hl-stack-trigger-left">
              <div class="hl-preview-avatars" aria-hidden="true">
                {previewRecords.map((r, idx) => (
                  <span key={`${r.id}-${idx}`} class="hl-preview-avatar">
                    <ItemIcon record={r} meta={meta} name={meta.displayName(r, lang)} size={20} />
                  </span>
                ))}
                {stackedItems.length > previewRecords.length && (
                  <span class="hl-preview-more">+{stackedItems.length - previewRecords.length}</span>
                )}
              </div>
              <span>{stackOpen ? t('highlight.stackLess') : t('highlight.stackMore', { n: stackedItems.length })}</span>
            </div>
            <span class="tray-chevron" aria-hidden="true">{stackOpen ? '⌃' : '⌄'}</span>
          </button>
          <div class="card-tray-body">
            <div class="card-tray-inner">
              <ul class="highlight-list hl-stacked-list">
                {stackedItems.map((h, i) => (
                  <HighlightRow key={i + VISIBLE_TOP} h={h} index={i + VISIBLE_TOP} meta={meta} lang={lang} />
                ))}
              </ul>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
