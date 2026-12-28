import { useEffect, useRef } from 'preact/hooks';
import type { MetadataIndex } from '../core/metadata';
import type { GachaRecord, GameId, MetaLang } from '../core/types';
import { formatNumber, metaLang, t, useLocale } from '../i18n';
import { type ImportPreviewAccount, resolveImport, useStore } from '../state/store';
import { ItemIcon } from './ItemIcon';

/** Rows of the full list rendered at most; the summary above still counts every record. */
const LIST_LIMIT = 500;

interface PoolGroup {
  id: string;
  name: string;
  records: GachaRecord[];
  five: number;
  four: number;
}

function groupByPool(records: GachaRecord[], meta: MetadataIndex | undefined): PoolGroup[] {
  const groups = new Map<string, PoolGroup>();
  for (const r of records) {
    const rule = meta?.definition.pools.find((p) => p.gachaTypes.includes(r.gachaType));
    const id = rule?.id ?? r.gachaType;
    let g = groups.get(id);
    if (!g) {
      g = { id, name: rule ? t(rule.nameKey) : t('imp.preview.unknownPool', { type: r.gachaType }), records: [], five: 0, four: 0 };
      groups.set(id, g);
    }
    g.records.push(r);
    if (r.rank === 5) g.five++;
    else if (r.rank === 4) g.four++;
  }
  // Pools in the game's own order.
  const order = meta?.definition.pools.map((p) => p.id) ?? [];
  return [...groups.values()].sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
}

const span = (records: GachaRecord[]) => {
  const times = records.map((r) => r.time).sort();
  const first = times[0]?.slice(0, 10) ?? '';
  const last = times[times.length - 1]?.slice(0, 10) ?? '';
  return first === last ? first : `${first} – ${last}`;
};

function Pool({ group, meta, lang }: { group: PoolGroup; meta: MetadataIndex | undefined; lang: MetaLang }) {
  const highlights = group.records.filter((r) => r.rank >= 4).reverse();
  const name = (r: GachaRecord) => (meta ? meta.displayName(r, lang) : r.name);
  return (
    <section class="import-pool">
      <div class="import-pool-head">
        <strong>{group.name}</strong>
        <span class="chip">{t('imp.preview.count', { n: formatNumber(group.records.length) })}</span>
      </div>
      <p class="muted small">
        {span(group.records)} · 5★ {group.five} · 4★ {group.four}
      </p>
      {highlights.length > 0 && (
        <ul class="import-highlights">
          {highlights.slice(0, 60).map((r) => (
            <li key={r.id} class={`r${r.rank}`} title={r.time}>
              {meta && <ItemIcon record={r} meta={meta} name={name(r)} size={22} />}
              <span>{name(r)}</span>
              <span class="muted small">{r.time.slice(5, 16)}</span>
            </li>
          ))}
          {highlights.length > 60 && <li class="muted small">+{highlights.length - 60}</li>}
        </ul>
      )}
    </section>
  );
}

function AccountPreview({ acc, metas, lang }: { acc: ImportPreviewAccount; metas: Partial<Record<GameId, MetadataIndex>>; lang: MetaLang }) {
  const meta = metas[acc.game];
  const groups = groupByPool(acc.records, meta);
  const newest = [...acc.records].reverse();
  const name = (r: GachaRecord) => (meta ? meta.displayName(r, lang) : r.name);
  const poolName = (r: GachaRecord) => groups.find((g) => g.records.includes(r))?.name ?? r.gachaType;
  return (
    <div class="import-account">
      <h3>
        {t(`game.${acc.game}`)} · UID {acc.uid}
        {acc.isNew && <span class="chip chip-accent">{t('imp.preview.newAccount')}</span>}
      </h3>
      {groups.map((g) => (
        <Pool key={g.id} group={g} meta={meta} lang={lang} />
      ))}
      <details class="import-all">
        <summary>{t('imp.preview.showAll', { n: formatNumber(acc.records.length) })}</summary>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th scope="col">{t('history.col.time')}</th>
                <th scope="col">{t('history.col.name')}</th>
                <th scope="col">{t('history.col.rank')}</th>
                <th scope="col">{t('imp.preview.pool')}</th>
              </tr>
            </thead>
            <tbody>
              {newest.slice(0, LIST_LIMIT).map((r) => (
                <tr key={r.id} class={`row-r${r.rank}`}>
                  <td>{r.time}</td>
                  <td>{name(r)}</td>
                  <td>{r.rank}★</td>
                  <td>{poolName(r)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {newest.length > LIST_LIMIT && <p class="muted small">{t('imp.preview.truncated', { n: formatNumber(LIST_LIMIT) })}</p>}
      </details>
    </div>
  );
}

/** Review of what an import adds, grouped by pool; nothing is saved until the user confirms. */
export function ImportPreview() {
  const pending = useStore((s) => s.pendingImport);
  const metas = useStore((s) => s.metas);
  const lang = metaLang(useLocale());
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const d = ref.current;
    if (pending && d && !d.open) d.showModal();
  }, [pending?.id]);

  if (!pending) return null;
  const total = pending.accounts.reduce((n, a) => n + a.records.length, 0);
  const cancel = () => resolveImport(pending.id, false);
  return (
    <dialog
      ref={ref}
      class="dialog import-preview"
      aria-labelledby="import-preview-title"
      onCancel={(e) => {
        e.preventDefault();
        cancel();
      }}
    >
      <h2 id="import-preview-title">{t('imp.preview.title')}</h2>
      <p class="muted">{t('imp.preview.body', { n: formatNumber(total) })}</p>
      {pending.accounts.map((acc) => (
        <AccountPreview key={`${acc.game}:${acc.uid}`} acc={acc} metas={metas} lang={lang} />
      ))}
      <div class="dialog-actions import-preview-actions">
        <button type="button" class="button" onClick={cancel}>
          {t('common.cancel')}
        </button>
        <button type="button" class="button button-primary" onClick={() => resolveImport(pending.id, true)}>
          {t('imp.preview.confirm', { n: formatNumber(total) })}
        </button>
      </div>
    </dialog>
  );
}
