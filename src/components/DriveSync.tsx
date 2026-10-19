import { useEffect, useState } from 'preact/hooks';
import { config } from '../config';
import { backupJson, canConnectSilently, cloudSnapshot, DRIVE_CHANGED, isConnected, NotConnectedError } from '../core/drive';
import { compareSnapshots, localSnapshot, type Comparison, type Side, type Snapshot } from '../core/sync';
import { formatBytes, formatDate, formatNumber, formatPercent, t, useLocale } from '../i18n';
import { href } from './router';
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
/**
 * @param quiet dashboard mode: render nothing unless there is something to act on (a side is
 *   newer, an anomaly, no backup yet, an error). Settings shows it in full.
 */
export function DriveSync({ quiet = false }: { quiet?: boolean }) {
  useLocale();
  const accounts = useStore((s) => s.accounts);
  const farm = useStore((s) => s.farm);
  const [state, setState] = useState<State>({ kind: 'idle' });
  const [connected, setConnected] = useState(false);
  const signature = [...accounts.map((a) => `${a.key}:${a.updatedAt}:${a.records.length}`), ...farm.map((p) => `${p.id}:${p.records.length}`)].join('|');

  const run = async () => {
    setState({ kind: 'checking' });
    try {
      const cloud = await cloudSnapshot();
      const local = localSnapshot(accounts, backupJson(accounts, farm), farm);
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
  if (quiet) {
    if (state.kind === 'idle' || state.kind === 'checking') return null;
    if (state.kind === 'done' && state.cmp.cloud && state.cmp.inSync) return null;
  }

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
      {state.kind === 'done' && <Result cmp={state.cmp} onRecheck={run} quiet={quiet} />}
    </section>
  );
}

function Result({ cmp, onRecheck, quiet }: { cmp: Comparison; onRecheck: () => void; quiet: boolean }) {
  const { local, cloud } = cmp;
  const goSettings = quiet && (
    <a class="button button-small" href={href('settings')}>
      {t('sync.goSettings')}
    </a>
  );
  if (!cloud)
    return (
      <div class="sync-prompt">
        <p class="notice">{t('sync.noCloud')}</p>
        {goSettings}
      </div>
    );
  const cell = (s: Snapshot, side: Side) => ({
    date: s.updatedAt ? formatDate(s.updatedAt) : '—',
    size: formatBytes(s.bytes),
    records: s.records === null ? '—' : formatNumber(s.records),
    accounts: s.accounts === null ? '—' : formatNumber(s.accounts),
    side,
  });
  const cols = [cell(local, 'local'), cell(cloud, 'cloud')];
  const a = cmp.anomaly;
  const table = (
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
  );
  const advice = cmp.newer === 'local' ? t('sync.localNewer') : cmp.newer === 'cloud' ? t('sync.cloudNewer') : t('sync.differs');

  return (
    <>
      {a ? (
        <div class="staleness staleness-danger sync-anomaly" role="alert">
          <strong>{t('sync.anomalyTitle', { side: t(`sync.${a.side}`) })}</strong>
          <span>
            {a.missingRecords !== null
              ? t('sync.anomalyRecords', { n: formatNumber(a.missingRecords), pct: formatPercent(a.sizeRatio, 0) })
              : t('sync.anomalySize', { pct: formatPercent(a.sizeRatio, 0) })}
          </span>
          <span>{t('sync.anomalyAdvice')}</span>
          {goSettings}
        </div>
      ) : cmp.inSync ? (
        <p class="sync-ok">{t('sync.inSync')}</p>
      ) : (
        <div class="sync-prompt">
          <p class="notice small">{advice}</p>
          {goSettings}
        </div>
      )}
      {cmp.inSync ? (
        <details class="sync-details">
          <summary>{t('sync.details')}</summary>
          {table}
        </details>
      ) : (
        table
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
