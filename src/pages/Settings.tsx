import { useEffect, useState } from 'preact/hooks';
import { config } from '../config';
import { DecryptError } from '../core/crypto';
import { downloadBackup, signOut, uploadBackup } from '../core/drive';
import { lastUpdate } from '../core/staleness';
import { formatDate, formatNumber, LOCALES, setLocale, t, useLocale } from '../i18n';
import { applyBackup, ensureGlobalStats, removeAccount, renameAccount, setStatsOptIn, toast, useStore } from '../state/store';

const MIN_PASSPHRASE = 8;

export function SettingsPage() {
  const locale = useLocale();
  const accounts = useStore((s) => s.accounts);
  const statsOptIn = useStore((s) => s.statsOptIn);
  const statsAvailable = useStore((s) => s.statsAvailable);
  const game = useStore((s) => s.game);
  const [passphrase, setPassphrase] = useState('');
  const [busy, setBusy] = useState<'up' | 'down' | null>(null);
  const passOk = passphrase.length >= MIN_PASSPHRASE;

  useEffect(() => {
    if (config.statsEnabled) void ensureGlobalStats(game);
  }, [game]);

  const backup = async () => {
    setBusy('up');
    try {
      const info = await uploadBackup(accounts, passphrase);
      toast('success', t('drive.uploaded', { date: formatDate(Date.parse(info.modifiedTime)) }));
    } catch (err) {
      toast('error', t('drive.error', { msg: (err as Error).message }), 8000);
    } finally {
      setBusy(null);
    }
  };

  const restore = async () => {
    setBusy('down');
    try {
      const payload = await downloadBackup(passphrase);
      if (!payload) return toast('info', t('drive.none'));
      const added = await applyBackup(payload.accounts);
      toast('success', t('drive.restored', { n: added, date: formatDate(payload.createdAt) }));
    } catch (err) {
      toast('error', err instanceof DecryptError ? t('drive.wrongPass') : t('drive.error', { msg: (err as Error).message }), 8000);
    } finally {
      setBusy(null);
    }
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
        {config.googleClientId ? (
          <div class="stack">
            <label class="field">
              <span>{t('drive.passphrase')}</span>
              <input
                type="password"
                autocomplete="new-password"
                value={passphrase}
                minLength={MIN_PASSPHRASE}
                onInput={(e) => setPassphrase((e.target as HTMLInputElement).value)}
              />
              <span class="muted small">{t('drive.passHint', { n: MIN_PASSPHRASE })}</span>
            </label>
            <div class="button-row">
              <button type="button" class="button button-primary" disabled={!passOk || !!busy || !accounts.length} onClick={backup}>
                {busy === 'up' ? t('common.working') : t('drive.backup')}
              </button>
              <button type="button" class="button" disabled={!passOk || !!busy} onClick={restore}>
                {busy === 'down' ? t('common.working') : t('drive.restore')}
              </button>
              <button type="button" class="link-button" onClick={() => void signOut().then(() => toast('info', t('drive.signedOut')))}>
                {t('drive.signOut')}
              </button>
            </div>
          </div>
        ) : (
          <p class="notice small">{t('drive.notConfigured')}</p>
        )}
      </section>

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
