import { useEffect, useState } from 'preact/hooks';
import { config } from '../config';
import { DecryptError } from '../core/crypto';
import { connectWithGoogle, downloadBackup, driveStatus, isConnected, NotConnectedError, signOut, uploadBackup } from '../core/drive';
import { lastUpdate } from '../core/staleness';
import { formatDate, formatNumber, LOCALES, setLocale, t, useLocale } from '../i18n';
import { DriveSync } from '../components/DriveSync';
import { applyBackup, ensureGlobalStats, getState, removeAccount, renameAccount, setStatsOptIn, toast, useStore } from '../state/store';

/** The user closed the Google popup or a prompt: not an error worth a toast. */
function isCancel(err: unknown): boolean {
  const e = err as Error;
  return e?.name === 'AbortError' || /popup_closed|popup_failed_to_open|access_denied/.test(e?.message ?? '');
}

export function SettingsPage() {
  const locale = useLocale();
  const accounts = useStore((s) => s.accounts);
  const statsOptIn = useStore((s) => s.statsOptIn);
  const statsAvailable = useStore((s) => s.statsAvailable);
  const game = useStore((s) => s.game);
  const [busy, setBusy] = useState<'up' | 'down' | null>(null);
  const [drive, setDrive] = useState(driveStatus);
  const [connected, setConnected] = useState(false);
  const refreshDrive = () => {
    setDrive(driveStatus());
    void isConnected().then(setConnected);
  };

  useEffect(() => {
    if (config.statsEnabled) void ensureGlobalStats(game);
  }, [game]);

  // Coming back from Google's consent screen: report the result and resume the action.
  useEffect(() => {
    refreshDrive();
    const params = new URLSearchParams(location.search);
    const result = params.get('google');
    const next = params.get('drive');
    if (!result && !next) return;
    history.replaceState(null, '', location.pathname);
    if (result === 'denied') toast('info', t('drive.denied'));
    else if (result === 'error') toast('error', t('drive.connectError'), 8000);
    else if (result === 'connected') {
      if (next === 'backup') void backup();
      else if (next === 'restore') void restore();
      else toast('success', t('drive.connectedToast'));
    }
  }, []);

  const backup = async () => {
    setBusy('up');
    try {
      // Merge whatever is already in the cloud first, so backing up from an empty or
      // outdated browser can never shrink the cloud copy.
      const cloud = await downloadBackup(() => prompt(t('drive.legacyPrompt')));
      if (cloud) await applyBackup(cloud.accounts);
      const info = await uploadBackup(getState().accounts);
      toast('success', t('drive.uploaded', { date: formatDate(Date.parse(info.modifiedTime)) }));
    } catch (err) {
      if (err instanceof NotConnectedError) return connectWithGoogle('backup');
      if (isCancel(err)) return;
      toast('error', err instanceof DecryptError ? t('drive.wrongPass') : t('drive.error', { msg: (err as Error).message }), 8000);
    } finally {
      setBusy(null);
      refreshDrive();
    }
  };

  const restore = async () => {
    setBusy('down');
    try {
      const payload = await downloadBackup(() => prompt(t('drive.legacyPrompt')));
      if (!payload) return toast('info', t('drive.none'));
      const added = await applyBackup(payload.accounts);
      toast('success', t('drive.restored', { n: added, date: formatDate(payload.createdAt) }));
    } catch (err) {
      if (err instanceof NotConnectedError) return connectWithGoogle('restore');
      if (isCancel(err)) return;
      toast('error', err instanceof DecryptError ? t('drive.wrongPass') : t('drive.error', { msg: (err as Error).message }), 8000);
    } finally {
      setBusy(null);
      refreshDrive();
    }
  };

  const disconnect = async () => {
    await signOut();
    refreshDrive();
    toast('info', t('drive.signedOut'));
  };

  return (
    <div class="page">
      <h1>{t('settings.title')}</h1>

      <section class="card">
        <h2 class="card-title">{t('settings.language')}</h2>
        <div class="segmented">
          {LOCALES.map((l) => (
            <button key={l.id} type="button" aria-pressed={locale === l.id} onClick={() => setLocale(l.id)}>
              {l.label}
            </button>
          ))}
        </div>
      </section>

      <section class="card" aria-labelledby="drive-title">
        <h2 id="drive-title" class="card-title">{t('drive.title')}</h2>
        <p>{t('drive.body')}</p>
        {config.googleClientId && connected && (
          <p class="chip chip-accent drive-status">
            {t('drive.connected')}
            {drive.lastBackup && ` · ${t('drive.lastBackup', { date: formatDate(Date.parse(drive.lastBackup)) })}`}
          </p>
        )}
        {config.googleClientId ? (
          <div class="button-row">
            <button type="button" class="button button-primary" disabled={!!busy || !accounts.length} onClick={backup}>
              {busy === 'up' ? t('common.working') : t('drive.backup')}
            </button>
            <button type="button" class="button" disabled={!!busy} onClick={restore}>
              {busy === 'down' ? t('common.working') : t('drive.restore')}
            </button>
            {connected && (
              <button type="button" class="link-button" onClick={disconnect}>
                {t('drive.signOut')}
              </button>
            )}
          </div>
        ) : (
          <p class="notice small">{t('drive.notConfigured')}</p>
        )}
      </section>

      <DriveSync />

      {config.statsEnabled && statsAvailable && (
        <section class="card" aria-labelledby="stats-title">
          <h2 id="stats-title" class="card-title">{t('stats.title')}</h2>
          <label class="toggle">
            <input type="checkbox" checked={statsOptIn} onChange={(e) => setStatsOptIn((e.target as HTMLInputElement).checked)} />
            <span>{t('stats.optIn')}</span>
          </label>
          <p class="muted small">{t('stats.body')}</p>
        </section>
      )}

      <section class="card" aria-labelledby="acc-title">
        <h2 id="acc-title" class="card-title">{t('accounts.title')}</h2>
        {accounts.length === 0 && <p class="muted">{t('accounts.none')}</p>}
        <ul class="account-list">
          {accounts.map((a) => {
            const last = lastUpdate(a);
            return (
              <li key={a.key}>
                <div>
                  <strong>{t(`game.${a.game}`)}</strong> · {a.nickname ? `${a.nickname} (${a.uid})` : a.uid}
                  <div class="muted small">
                    {t('accounts.meta', { n: formatNumber(a.records.length), date: last ? formatDate(last) : '—' })}
                  </div>
                </div>
                <div class="button-row">
                  <button
                    type="button"
                    class="button button-small"
                    onClick={() => {
                      const name = prompt(t('accounts.renamePrompt'), a.nickname ?? '');
                      if (name !== null) void renameAccount(a.key, name);
                    }}
                  >
                    {t('accounts.rename')}
                  </button>
                  <button
                    type="button"
                    class="button button-small button-danger"
                    onClick={() => {
                      if (confirm(t('accounts.deleteConfirm', { uid: a.uid }))) void removeAccount(a.key);
                    }}
                  >
                    {t('accounts.delete')}
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
