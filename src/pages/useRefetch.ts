import { useState } from 'preact/hooks';
import { config } from '../config';
import { parseGachaUrl } from '../core/authkey';
import { fetchGachaLog, GachaApiError } from '../core/fetcher';
import { analyseAccount } from '../core/pity';
import { buildContribution, submitContribution } from '../core/stats';
import type { Account } from '../core/types';
import { apiLang, getLocale, t } from '../i18n';
import { applyFetchResult, autoBackupAfterImport, ensureMeta, getState, latestIdFor, toast } from '../state/store';

/** Shared "fetch from an AuthKey URL" flow used by the import page and the refresh button. */
export function useRefetch() {
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);

  const runUrl = async (url: string): Promise<boolean> => {
    let parsed;
    try {
      parsed = parseGachaUrl(url);
    } catch (err) {
      toast('error', t(`url.error.${(err as { code?: string }).code ?? 'no-url'}`));
      return false;
    }
    setBusy(true);
    setProgress(0);
    try {
      const meta = await ensureMeta(parsed.game);
      const lang = apiLang(getLocale());
      const result = await fetchGachaLog({
        parsed,
        meta,
        lang,
        latestKnownId: (uid, pool) => latestIdFor(parsed.game, uid, pool.gachaTypes),
        onProgress: (p) => setProgress(p.fetched),
      });
      const applied = await applyFetchResult(parsed, url, result, lang);
      if (!applied) {
        toast('info', t('import.noRecords'));
        return false;
      }
      if (applied.cancelled) {
        toast('info', t('import.cancelled'));
        return false;
      }
      toast('success', t('import.fetched', { n: applied.added, uid: applied.account.uid }));
      await autoBackupAfterImport();
      if (config.statsEnabled && getState().statsAvailable && getState().statsOptIn) {
        const contribution = await buildContribution(parsed.game, applied.account.uid, analyseAccount(applied.account, meta));
        submitContribution(contribution).catch((e) => console.warn('[stats]', e));
      }
      return true;
    } catch (err) {
      const code = err instanceof GachaApiError ? err.code : 'unknown';
      toast('error', t(`api.error.${code}`), 8000);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const run = (account: Account) => (account.savedUrl ? runUrl(account.savedUrl.url) : Promise.resolve(false));

  return { busy, progress, run, runUrl };
}
