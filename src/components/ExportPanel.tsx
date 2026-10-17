import { useState } from 'preact/hooks';
import type { MetadataIndex } from '../core/metadata';
import type { Account, GameId } from '../core/types';
import { exportLegacy, exportUigfV4, type ExportWarnings } from '../core/uigf';
import { t } from '../i18n';
import { toast } from '../state/store';
import { downloadBlob } from '../core/share';
import { downloadJson, stamp } from './download';

function report(w: ExportWarnings) {
  if (w.missingItemId) toast('info', t('export.missingItemId', { n: w.missingItemId }), 8000);
  else toast('success', t('export.done'));
}

export function ExportPanel(props: {
  account: Account;
  all: Account[];
  metas: Partial<Record<GameId, MetadataIndex>>;
}) {
  const { account, all, metas } = props;
  const [menuOpen, setMenuOpen] = useState(false);

  const exportOne = () => {
    const { json, warnings } = exportUigfV4([account], metas);
    downloadJson(json, `UIGF_${account.game}_${account.uid}_${stamp()}.json`);
    report(warnings);
    setMenuOpen(false);
  };
  const exportAll = () => {
    const { json, warnings } = exportUigfV4(all, metas);
    downloadJson(json, `UIGF_all_${stamp()}.json`);
    report(warnings);
    setMenuOpen(false);
  };
  const exportExcelFile = async () => {
    const { exportExcel } = await import('../core/excel');
    const bytes = exportExcel(account, metas[account.game]);
    downloadBlob(
      new Blob([bytes as BlobPart], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
      `PityCounts_${account.game}_${account.uid}_${stamp()}.xlsx`,
    );
    toast('success', t('export.done'));
    setMenuOpen(false);
  };
  const exportOld = () => {
    const { json, warnings } = exportLegacy(account, metas[account.game]);
    const prefix = account.game === 'hkrpg' ? 'SRGF' : 'UIGF_v3';
    downloadJson(json, `${prefix}_${account.uid}_${stamp()}.json`);
    report(warnings);
    setMenuOpen(false);
  };

  return (
    <div class="button-row export-actions">
      <div class="split-button">
        <button type="button" class="button button-primary split-main" onClick={exportOne}>
          <span class="icon-optical-download" aria-hidden="true">⬇</span>
          <span>{t('export.uigf4')}</span>
        </button>
        <button
          type="button"
          class="button button-primary split-trigger"
          aria-expanded={menuOpen}
          aria-label={t('export.moreFormats')}
          onClick={() => setMenuOpen(!menuOpen)}
        >
          ⌄
        </button>
        {menuOpen && (
          <div class="split-menu" role="menu">
            <button type="button" role="menuitem" onClick={exportExcelFile}>
              {t('export.excel')}
            </button>
            {all.length > 1 && (
              <button type="button" role="menuitem" onClick={exportAll}>
                {t('export.all', { n: all.length })}
              </button>
            )}
            {account.game !== 'nap' && (
              <button type="button" role="menuitem" onClick={exportOld}>
                {account.game === 'hkrpg' ? t('export.srgf') : t('export.uigf3')}
              </button>
            )}
          </div>
        )}
      </div>
      <button type="button" class="button" onClick={exportExcelFile}>
        {t('export.excel')}
      </button>
      {all.length > 1 && (
        <button type="button" class="button" onClick={exportAll}>
          {t('export.all', { n: all.length })}
        </button>
      )}
      {account.game !== 'nap' && (
        <button type="button" class="button" onClick={exportOld}>
          {account.game === 'hkrpg' ? t('export.srgf') : t('export.uigf3')}
        </button>
      )}
    </div>
  );
}
