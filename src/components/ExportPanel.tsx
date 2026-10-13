import type { MetadataIndex } from '../core/metadata';
import type { Account, GameId } from '../core/types';
import { exportLegacy, exportUigfV4, type ExportWarnings } from '../core/uigf';
import { t } from '../i18n';
import { toast } from '../state/store';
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
  const exportOne = () => {
    const { json, warnings } = exportUigfV4([account], metas);
    downloadJson(json, `UIGF_${account.game}_${account.uid}_${stamp()}.json`);
    report(warnings);
  };
  const exportAll = () => {
    const { json, warnings } = exportUigfV4(all, metas);
    downloadJson(json, `UIGF_all_${stamp()}.json`);
    report(warnings);
  };
  const exportOld = () => {
    const { json, warnings } = exportLegacy(account, metas[account.game]);
    const prefix = account.game === 'hkrpg' ? 'SRGF' : 'UIGF_v3';
    downloadJson(json, `${prefix}_${account.uid}_${stamp()}.json`);
    report(warnings);
  };
  return (
    <div class="button-row">
      <button type="button" class="button" onClick={exportOne}>
        {t('export.uigf4')}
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
