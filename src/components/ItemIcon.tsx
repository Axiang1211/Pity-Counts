import { useState } from 'preact/hooks';
import type { MetadataIndex } from '../core/metadata';
import type { GachaRecord } from '../core/types';

/**
 * Character / weapon icon from the Fandom wiki, with a rarity-tinted initial as fallback.
 * Fandom rejects hotlinks that carry a Referer, hence referrerpolicy="no-referrer".
 */
export function ItemIcon({
  record,
  meta,
  name,
  size = 28,
}: {
  record: Pick<GachaRecord, 'itemId' | 'rank'> & { name?: string };
  meta: MetadataIndex;
  name: string;
  size?: number;
}) {
  const url = meta.iconUrl(record.itemId, record.name || name);
  const [failed, setFailed] = useState(false);
  if (!url || failed) {
    return (
      <span class={`item-icon item-icon-fallback r${record.rank}`} style={{ width: size, height: size }} aria-hidden="true">
        {name.slice(0, 1)}
      </span>
    );
  }
  return (
    <img
      class={`item-icon r${record.rank}`}
      // Must be applied before src, or the first request may still carry a Referer.
      referrerpolicy="no-referrer"
      src={url}
      width={size}
      height={size}
      alt=""
      loading="lazy"
      decoding="async"
      onError={() => setFailed(true)}
    />
  );
}
