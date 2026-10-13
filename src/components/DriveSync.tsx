import { useEffect, useState } from 'preact/hooks';
import { config } from '../config';
import { backupJson, canConnectSilently, cloudSnapshot, DRIVE_CHANGED, isConnected, NotConnectedError } from '../core/drive';
import { compareSnapshots, localSnapshot, type Comparison, type Side, type Snapshot } from '../core/sync';
import { formatBytes, formatDate, formatNumber, formatPercent, t, useLocale } from '../i18n';
import { useStore } from '../state/store';

type State = { kind: 'idle' } | { kind: 'checking' } | { kind: 'done'; cmp: Comparison } | { kind: 'error'; msg: string };

function isCancel(err: unknown): boolean {
  const e = err as Error;
  return e?.name === 'AbortError' || /popup_closed|popup_failed_to_open|access_denied/.test(e?.message ?? '');
}

function Badge({ side, winner, yes, no }: { side: Side; winner: Side | 'same' | null; yes: string; no: string }) {
  if (!winner || winner === 'same') return null;
  const win = winner === side;
  return <span class={`tag ${win ? 'tag-won' : 'tag-lost'}`}>{win ? yes : no}</span>;
}

/**
 * Local vs Google Drive comparison. With the server-side connection it runs by itself on every
 * visit (and again after imports, fetches and backups). In the popup fallback it runs once this
 * visit holds a token; before that, one click starts it, because browsers only open Google's
 * sign-in window from a user gesture.
 */
export function DriveSync() {
  useLocale();
  const accounts = useStore((s) => s.accounts);
  const [state, setState] = useState<State>({ kind: 'idle' });
  const [connected, setConnected] = useState(false);
  const signature = accounts.map((a) => `${a.key}:${a.updatedAt}:${a.records.length}`).join('|');

  const run = async () => {
    setState({ kind: 'checking' });
    try {
      const cloud = await cloudSnapshot();
      const local = localSnapshot(accounts, backupJson(accounts));
      setState({ kind: 'done', cmp: compareSnapshots(local, cloud) });
    } catch (err) {
      if (err instanceof NotConnectedError) return setConnected(false);
      setState(isCancel(err) ? { kind: 'idle' } : { kind: 'error', msg: (err as Error).message });
    }
  };

  useEffect(() => {
    if (config.googleClientId) void isConnected().then(setConnected);
  }, []);

  useEffect(() => {
    if (connected)
      void canConnectSilently().then((ok) => {
        if (ok) void run();
      });
  }, [connected, signature]);

  useEffect(() => {
    const onChange = () => void run();
    window.addEventListener(DRIVE_CHANGED, onChange);
    return () => window.removeEventListener(DRIVE_CHANGED, onChange);
  }, [signature]);

  if (!connected) return null;

  return (
    <section class="card drive-sync" aria-labelledby="sync-title" aria-busy={state.kind === 'checking'}>
      <h2 id="sync-title" class="card-title">{t('sync.title')}</h2>
      {state.kind === 'idle' && (
        <div class="sync-prompt">
          <p class="muted">{t('sync.checkPrompt')}</p>
          <button type="button" class="button button-primary" onClick={run}>
            {t('sync.check')}
          </button>
        </div>
      )}
      {state.kind === 'checking' && <p class="muted">{t('sync.checking')}</p>}
      {state.kind === 'error' && (
        <div class="sync-prompt">
          <p class="notice small">{t('sync.error', { msg: state.msg })}</p>
          <button type="button" class="button" onClick={run}>
            {t('sync.check')}
          </button>
        </div>
      )}
      {state.kind === 'done' && <Result cmp={state.cmp} onRecheck={run} />}
    </section>
  );
}

function Result({ cmp, onRecheck }: { cmp: Comparison; onRecheck: () => void }) {
  const { local, cloud } = cmp;
  if (!cloud) return <p class="notice">{t('sync.noCloud')}</p>;
  const cell = (s: Snapshot, side: Side) => ({
    date: s.updatedAt ? formatDate(s.updatedAt) : '—',
    size: formatBytes(s.bytes),
    records: s.records === null ? '—' : formatNumber(s.records),
    accounts: s.accounts === null ? '—' : formatNumber(s.accounts),
    side,
  });
  const cols = [cell(local, 'local'), cell(cloud, 'cloud')];
  const a = cmp.anomaly;
  return (
    <>
      {a && (
        <div class="staleness staleness-danger sync-anomaly" role="alert">
          <strong>{t('sync.anomalyTitle', { side: t(`sync.${a.side}`) })}</strong>
          <span>
            {a.missingRecords !== null
              ? t('sync.anomalyRecords', { n: formatNumber(a.missingRecords), pct: formatPercent(a.sizeRatio, 0) })
              : t('sync.anomalySize', { pct: formatPercent(a.sizeRatio, 0) })}
          </span>
          <span>{t('sync.anomalyAdvice')}</span>
        </div>
      )}
      <div class="table-wrap">
        <table class="data-table sync-table">
          <thead>
            <tr>
              <th scope="col" />
              {cols.map((c) => (
                <th key={c.side} scope="col">
                  {t(`sync.${c.side}`)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row">{t('sync.updated')}</th>
              {cols.map((c) => (
                <td key={c.side}>
                  {c.date} <Badge side={c.side} winner={cmp.newer} yes={t('sync.newer')} no={t('sync.older')} />
                </td>
              ))}
            </tr>
            <tr>
              <th scope="row">{t('sync.size')}</th>
              {cols.map((c) => (
                <td key={c.side}>
                  {c.size} <Badge side={c.side} winner={cmp.larger} yes={t('sync.larger')} no={t('sync.smaller')} />
                </td>
              ))}
            </tr>
            <tr>
              <th scope="row">{t('sync.records')}</th>
              {cols.map((c) => (
                <td key={c.side}>{c.records}</td>
              ))}
            </tr>
            <tr>
              <th scope="row">{t('sync.accounts')}</th>
              {cols.map((c) => (
                <td key={c.side}>{c.accounts}</td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
      {!a && (
        <p class={cmp.inSync ? 'sync-ok' : 'notice small'}>
          {cmp.inSync ? t('sync.inSync') : cmp.newer === 'local' ? t('sync.localNewer') : cmp.newer === 'cloud' ? t('sync.cloudNewer') : t('sync.differs')}
        </p>
      )}
      <p class="muted small">
        {t('sync.mergeNote')}{' '}
        <button type="button" class="link-button" onClick={onRecheck}>
          {t('sync.recheck')}
        </button>
      </p>
    </>
  );
}
