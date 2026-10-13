import { useEffect, useRef } from 'preact/hooks';
import type { MetadataIndex } from '../core/metadata';
import type { FiveStarPull, PoolAnalysis } from '../core/pity';
import { metaLang, t, useLocale } from '../i18n';
import { ItemIcon } from './ItemIcon';

function outcomeOf(f: FiveStarPull, tracked: boolean): 'won' | 'lost' | 'guaranteed' | 'na' {
  if (!tracked || f.featured === undefined) return 'na';
  return f.guaranteed ? 'guaranteed' : f.featured ? 'won' : 'lost';
}

/**
 * One bar per 5★ in pull order, height = pulls spent. Lost 50/50s are drawn hollow so they
 * read differently without relying on colour; every bar carries its number and icon.
 */
export function PityBars({ pool, meta }: { pool: PoolAnalysis; meta: MetadataIndex }) {
  const lang = metaLang(useLocale());
  const { rule } = pool;
  const tracked = rule.featuredRate !== undefined;
  const softFrac = rule.softPityStart / rule.hardPity;
  const scroller = useRef<HTMLDivElement>(null);
  // Open on the most recent 5★, like the table below.
  useEffect(() => {
    const el = scroller.current;
    if (el) el.scrollLeft = el.scrollWidth;
  }, [pool.fiveStars.length]);

  return (
    <figure class="card chart-card pity-bars-card">
      <figcaption>
        <h3>{t('history.pityTitle')}</h3>
        {tracked && (
          <span class="chart-legend">
            <span>
              <i class="pb-key pb-key-won" aria-hidden="true" />
              {t('history.legendWon')}
            </span>
            <span>
              <i class="pb-key pb-key-lost" aria-hidden="true" />
              {t('pool.tag.lost')}
            </span>
          </span>
        )}
      </figcaption>
      {pool.fiveStars.length === 0 ? (
        <p class="muted">{t('history.noFive')}</p>
      ) : (
        <div class="pity-bars-scroll" ref={scroller}>
          <ol class="pity-bars" aria-label={t('history.pityAria')}>
            <li class="pb-soft" style={{ bottom: `calc(var(--pb-icon) + ${softFrac} * var(--pb-track))` }} aria-hidden="true">
              <span>{t('history.softLine', { n: rule.softPityStart })}</span>
            </li>
            {pool.fiveStars.map((f) => {
              const outcome = outcomeOf(f, tracked);
              const name = meta.displayName(f.record, lang);
              const label = `${name} · ${t('history.pityValue', { n: f.pity })}${outcome !== 'na' ? ` · ${t(`pool.tag.${outcome}`)}` : ''} · ${f.record.time.slice(0, 10)}`;
              return (
                <li key={f.record.id} class={`pb-col pb-${outcome}`} title={label} aria-label={label}>
                  <div class="pb-track">
                    <span class="pb-num">{f.pity}</span>
                    <span class="pb-bar" style={{ height: `${Math.min(1, f.pity / rule.hardPity) * 100}%` }} />
                  </div>
                  <ItemIcon record={f.record} meta={meta} name={name} size={28} />
                </li>
              );
            })}
          </ol>
        </div>
      )}
    </figure>
  );
}
