import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import {
  FARM_RULES,
  farmPity,
  farmPityTone,
  farmStats,
  groupBatches,
  mergeFarm,
  type FarmRecord,
  type FarmStatus,
  type FarmUnit,
} from '../core/farm';
import { FarmLoginRequired, farmDeleteServerData, farmLogout, farmMe, farmSync, type FarmMe } from '../core/farmApi';
import type { FarmPlayer } from '../core/farmStorage';
import { formatDate, formatNumber, formatPercent, t, useLocale } from '../i18n';
import { autoBackupAfterImport, getState, removeFarmEverywhere, restoreFarmFromDrive, saveFarm, toast, useStore } from '../state/store';

const FARM_URL = 'https://dcplay.dreamsworld.top/';
const PAGE_SIZE = 20;
/** Matches the server's limit on the refresh button. */
const REFRESH_COOLDOWN_MS = 30_000;

function maxId(records: FarmRecord[]): number | null {
  return records.length ? records[0]!.id : null;
}

// ---------------------------------------------------------------------------------------------

function Meter({ value, max, marks, label, note }: { value: number | null; max: number; marks: { at: number; label: string }[]; label: string; note: string }) {
  const frac = value === null ? 0 : Math.min(1, value / max);
  return (
    <div class="farm-meter">
      <div class="bar" role="img" aria-label={label}>
        <div class="bar-fill" style={{ width: `${frac * 100}%` }} />
        {marks.map((m) => (
          <div key={m.at} class="bar-mark" style={{ left: `${((m.at - 1) / max) * 100}%` }} title={m.label} />
        ))}
      </div>
      <p class="muted small farm-meter-note">{note}</p>
    </div>
  );
}

function PityCard({ records }: { records: FarmRecord[] }) {
  const pity = farmPity(records);
  const { five, four } = FARM_RULES;
  const unknown = pity.five === null;
  return (
    <section class="card farm-pity" aria-labelledby="farm-pity-title">
      <h2 id="farm-pity-title" class="card-title">
        {t('farm.pity.title')}
      </h2>
      <div class="farm-pity-grid">
        <div>
          <div class="pity-number">
            <span class="pity-value">{pity.five ?? '?'}</span>
            <span class="muted">/ {five.hardPity}</span>
            <span class="pity-caption">{t('farm.pity.five')}</span>
          </div>
          <Meter
            value={pity.five}
            max={five.hardPity}
            label={unknown ? t('farm.pity.unknown') : t('farm.pity.fiveAria', { n: pity.five!, max: five.hardPity })}
            marks={[
              { at: five.softPityStart, label: t('farm.pity.soft', { n: five.softPityStart }) },
              { at: five.hardPity, label: t('farm.pity.hard', { n: five.hardPity }) },
            ]}
            note={t('farm.pity.fiveRule', { soft: five.softPityStart, hard: five.hardPity })}
          />
          <p class="small">
            {pity.nextFive === null ? t('farm.pity.unknown') : t('farm.pity.nextFive', { p: formatPercent(pity.nextFive, 1) })}
          </p>
        </div>
        <div>
          <div class="pity-number">
            <span class="pity-value">{pity.four ?? '?'}</span>
            <span class="muted">/ {four.hardPity}</span>
            <span class="pity-caption">{t('farm.pity.four')}</span>
          </div>
          <Meter
            value={pity.four}
            max={four.hardPity}
            label={pity.four === null ? t('farm.pity.unknown') : t('farm.pity.fourAria', { n: pity.four, max: four.hardPity })}
            marks={[{ at: four.hardPity, label: t('farm.pity.hard', { n: four.hardPity }) }]}
            note={t('farm.pity.fourRule', { hard: four.hardPity })}
          />
          <p class="small">
            {pity.nextFour === null ? t('farm.pity.unknown') : t('farm.pity.nextFour', { p: formatPercent(pity.nextFour, 1) })}
          </p>
        </div>
      </div>
      {unknown && (
        <p class="notice small">
          {t('farm.pity.unknownBody', { days: FARM_RULES.historyDays })}
          {pity.lastKnown?.five != null && ` ${t('farm.pity.lastKnown', { n: pity.lastKnown.five, date: pity.lastKnown.time.slice(0, 10) })}`}
        </p>
      )}
    </section>
  );
}

function StatsCard({ records }: { records: FarmRecord[] }) {
  const s = farmStats(records);
  return (
    <>
      <section class="summary-grid farm-summary" aria-label={t('farm.stats.label')}>
        <div class="stat-tile">
          <span class="stat-label">{t('farm.stats.total')}</span>
          <span class="stat-value">{formatNumber(s.total)}</span>
          <span class="muted small">{t('farm.stats.coins', { n: formatNumber(s.coins) })}</span>
        </div>
        <div class="stat-tile">
          <span class="stat-label">{t('farm.stats.five')}</span>
          <span class="stat-value">{formatNumber(s.five)}</span>
          <span class="muted small">{s.total ? formatPercent(s.five / s.total, 2) : '—'}</span>
        </div>
        <div class="stat-tile">
          <span class="stat-label">{t('farm.stats.four')}</span>
          <span class="stat-value">{formatNumber(s.four)}</span>
          <span class="muted small">{s.total ? formatPercent(s.four / s.total, 2) : '—'}</span>
        </div>
        <div class="stat-tile">
          <span class="stat-label">{t('farm.stats.avgFive')}</span>
          <span class="stat-value">{s.avgFive === null ? '—' : formatNumber(s.avgFive, 1)}</span>
        </div>
      </section>
      {s.fiveList.length > 0 && (
        <section class="card" aria-labelledby="farm-five-title">
          <h2 id="farm-five-title" class="card-title">
            {t('farm.stats.fiveList')}
          </h2>
          <ul class="five-chips">
            {s.fiveList.map(({ record, pity }) => (
              <li key={record.id} class="five-chip chip-won" title={record.time}>
                <span class="item-icon item-icon-fallback r5" style={{ width: 24, height: 24 }} aria-hidden="true">
                  {record.name.slice(0, 1)}
                </span>
                <span class="five-chip-name">{record.name}</span>
                <span class="five-inline-bar" aria-hidden="true">
                  {pity !== null && (
                    <span class={`pity-bg-${farmPityTone(pity)}`} style={{ width: `${Math.min(100, (pity / FARM_RULES.five.hardPity) * 100)}%` }} />
                  )}
                </span>
                <b class={pity === null ? 'muted' : `pity-${farmPityTone(pity)}`}>{pity ?? '—'}</b>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

function RecordRow({ r, nested }: { r: FarmRecord; nested?: boolean }) {
  const pity = r.stars >= 5 ? r.pullNo5 : r.stars === 4 ? r.pullNo4 : null;
  return (
    <tr class={`row-r${Math.min(5, Math.max(1, r.stars))} ${nested ? 'row-nested' : ''}`}>
      <td class="cell-time">{r.time}</td>
      <td class="cell-name">{r.name}</td>
      <td>
        <span class="rank-stars">{r.stars}★</span>
      </td>
      <td>{pity === null ? <span class="muted">—</span> : <b class={r.stars >= 5 ? `pity-${farmPityTone(pity)}` : undefined}>{t('farm.history.nth', { n: pity })}</b>}</td>
    </tr>
  );
}

function BatchRows({ unit, open, onToggle }: { unit: Extract<FarmUnit, { kind: 'batch' }>; open: boolean; onToggle: () => void }) {
  const best = Math.max(...unit.records.map((r) => r.stars));
  const highlights = unit.records.filter((r) => r.stars >= 4);
  return (
    <>
      <tr class={`row-batch row-r${Math.min(5, Math.max(1, best))}`}>
        <td class="cell-time">{unit.records.at(-1)!.time}</td>
        <td class="cell-name" colSpan={2}>
          <button type="button" class="link-button batch-toggle" aria-expanded={open} onClick={onToggle}>
            {open ? '▾' : '▸'} {t('farm.history.batch', { n: unit.records.length })}
          </button>
          {highlights.length > 0 && (
            <span class="batch-highlights">
              {highlights.map((r) => (
                <span key={r.id} class={`tag ${r.stars >= 5 ? 'tag-won' : ''}`}>
                  {r.stars}★ {r.name}
                </span>
              ))}
            </span>
          )}
        </td>
        <td>
          <span class="rank-stars">{t('farm.history.best', { n: best })}</span>
        </td>
      </tr>
      {open && unit.records.map((r) => <RecordRow key={r.id} r={r} nested />)}
    </>
  );
}

function HistoryCard({ records }: { records: FarmRecord[] }) {
  const starsPresent = useMemo(() => [...new Set(records.map((r) => r.stars))].sort((a, b) => b - a), [records]);
  const [hidden, setHidden] = useState<Set<number>>(new Set());
  const [grouped, setGrouped] = useState(true);
  const [page, setPage] = useState(0);
  const [open, setOpen] = useState<Set<string>>(new Set());

  const filtered = hidden.size ? records.filter((r) => !hidden.has(r.stars)) : records;
  // Grouping only makes sense when every pull of a multi-pull is visible.
  const units: FarmUnit[] = grouped && !hidden.size ? groupBatches(filtered) : filtered.map((record) => ({ kind: 'single', record }));
  const pages = Math.max(1, Math.ceil(units.length / PAGE_SIZE));
  const current = Math.min(page, pages - 1);
  const shown = units.slice(current * PAGE_SIZE, (current + 1) * PAGE_SIZE);

  const toggleStar = (n: number) => {
    const next = new Set(hidden);
    next.has(n) ? next.delete(n) : next.add(n);
    setHidden(next);
    setPage(0);
  };

  return (
    <section class="card" aria-labelledby="farm-history-title">
      <div class="history-toolbar">
        <h2 id="farm-history-title" class="card-title">
          {t('farm.history.title')}
        </h2>
        <div class="button-row">
          <div class="segmented" role="group" aria-label={t('history.filter')}>
            {starsPresent.map((n) => (
              <button key={n} type="button" aria-pressed={!hidden.has(n)} onClick={() => toggleStar(n)}>
                <span class={`swatch r${Math.min(5, Math.max(1, n))}`} aria-hidden="true" /> {n}★
              </button>
            ))}
          </div>
          <label class="toggle small">
            <input type="checkbox" checked={grouped} disabled={hidden.size > 0} onChange={(e) => (setGrouped((e.target as HTMLInputElement).checked), setPage(0))} />
            {t('farm.history.group')}
          </label>
        </div>
      </div>
      <div class="table-wrap">
        <table class="data-table history-table farm-table">
          <thead>
            <tr>
              <th scope="col">{t('history.col.time')}</th>
              <th scope="col">{t('history.col.name')}</th>
              <th scope="col">{t('history.col.rank')}</th>
              <th scope="col">{t('farm.history.col.pity')}</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((u) =>
              u.kind === 'single' ? (
                <RecordRow key={u.record.id} r={u.record} />
              ) : (
                <BatchRows
                  key={u.id}
                  unit={u}
                  open={open.has(u.id)}
                  onToggle={() => {
                    const next = new Set(open);
                    next.has(u.id) ? next.delete(u.id) : next.add(u.id);
                    setOpen(next);
                  }}
                />
              ),
            )}
          </tbody>
        </table>
      </div>
      {filtered.length === 0 && <p class="muted">{t('history.empty')}</p>}
      {pages > 1 && (
        <nav class="pager" aria-label={t('farm.history.pager')}>
          <button type="button" class="button button-small" disabled={current === 0} onClick={() => setPage(current - 1)}>
            ← {t('farm.history.prev')}
          </button>
          <span class="muted small">{t('farm.history.page', { n: current + 1, total: pages })}</span>
          <button type="button" class="button button-small" disabled={current >= pages - 1} onClick={() => setPage(current + 1)}>
            {t('farm.history.next')} →
          </button>
        </nav>
      )}
      <p class="muted small">{t('farm.history.timeNote')}</p>
    </section>
  );
}

// ---------------------------------------------------------------------------------------------

function LoginCard({ providers }: { providers: NonNullable<FarmMe['providers']> }) {
  return (
    <section class="card farm-login">
      <h1>{t('farm.title')}</h1>
      <p>{t('farm.login.body')}</p>
      <div class="button-row farm-login-buttons">
        {providers.discord && (
          <a class="button button-primary" href="/api/farm/login?return=%2Ffarm">
            {t('farm.login.button')}
          </a>
        )}
        {providers.google && (
          <a class="button" href="/api/farm/google/login?return=%2Ffarm">
            {t('farm.login.google')}
          </a>
        )}
      </div>
      <ul class="muted small farm-login-notes">
        <li>{t('farm.login.scope')}</li>
        {providers.google && <li>{t('farm.login.googleNote')}</li>}
        <li>
          {t('farm.login.privacy')} <a href="/privacy">{t('nav.privacy')}</a>
        </li>
      </ul>
    </section>
  );
}

const STATUS_NOTICE: Partial<Record<FarmStatus, string>> = {
  maintenance: 'farm.status.maintenance',
  unavailable: 'farm.status.unavailable',
  busy: 'farm.status.busy',
};

export function FarmPage() {
  useLocale();
  const [me, setMe] = useState<FarmMe | null>(null);
  const [player, setPlayer] = useState<FarmPlayer | null>(null);
  const [status, setStatus] = useState<FarmStatus | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [cooldownUntil, setCooldownUntil] = useState(0);
  const [, tick] = useState(0);
  const playerRef = useRef<FarmPlayer | null>(null);
  playerRef.current = player;

  // Coming back from Discord.
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const result = params.get('login');
    if (!result) return;
    if (result === 'denied') toast('info', t('farm.login.denied'));
    else if (result === 'error') toast('error', t('farm.login.error'));
    params.delete('login');
    const rest = params.toString();
    history.replaceState(null, '', location.pathname + (rest ? `?${rest}` : ''));
  }, []);

  useEffect(() => {
    void farmMe()
      .then(setMe)
      .catch(() => setMe({ enabled: false, user: null }));
  }, []);

  const sync = async (refresh: boolean) => {
    const current = playerRef.current;
    if (!current) return;
    setSyncing(true);
    try {
      const res = await farmSync(maxId(current.records), refresh);
      const records = mergeFarm(current.records, res.records);
      const gained = records.length > current.records.length;
      const next: FarmPlayer = {
        id: current.id,
        records,
        fetchedAt: res.fetchedAt ?? current.fetchedAt,
        updatedAt: gained ? Date.now() : current.updatedAt,
      };
      await saveFarm(next);
      playerRef.current = next;
      setPlayer(next);
      // New pulls go to Google Drive like every other game's records (when Drive is connected).
      if (gained) void autoBackupAfterImport();
      setStatus(res.status);
      setCooldownUntil(Date.now() + (res.retryAfter ? res.retryAfter * 1000 : REFRESH_COOLDOWN_MS));
      if (res.retryAfter && refresh) toast('info', t('farm.refreshWait', { n: res.retryAfter }));
    } catch (e) {
      if (e instanceof FarmLoginRequired) setMe((m) => (m ? { ...m, user: null } : m));
      else setStatus('unavailable');
    } finally {
      setSyncing(false);
    }
  };

  // Logged in: show what this browser has, then sync once.
  const userId = me?.user?.id;
  // Wait for the store to have loaded this device's saved farm players.
  const storeReady = useStore((x) => x.ready);
  useEffect(() => {
    if (!userId || !storeReady) return;
    let cancelled = false;
    void (async () => {
      // New device: bring this player's records back from the Drive backup first.
      if (!getState().farm.some((p) => p.id === userId)) await restoreFarmFromDrive(userId);
      if (cancelled) return;
      const p = getState().farm.find((x) => x.id === userId) ?? { id: userId, records: [], fetchedAt: null };
      playerRef.current = p;
      setPlayer(p);
      void sync(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [userId, storeReady]);

  // Re-render each second while the refresh button is cooling down.
  useEffect(() => {
    if (cooldownUntil <= Date.now()) return;
    const id = setInterval(() => {
      tick((n) => n + 1);
      if (cooldownUntil <= Date.now()) clearInterval(id);
    }, 1000);
    return () => clearInterval(id);
  }, [cooldownUntil]);

  const logout = async () => {
    await farmLogout().catch(() => undefined);
    setPlayer(null);
    setStatus(null);
    setMe((m) => (m ? { ...m, user: null } : m));
  };

  const deleteAll = async () => {
    if (!userId || !confirm(t('farm.delete.confirm'))) return;
    try {
      await farmDeleteServerData();
      await removeFarmEverywhere(userId);
      setPlayer(null);
      setStatus(null);
      setMe((m) => (m ? { ...m, user: null } : m));
      toast('success', t('farm.delete.done'));
    } catch {
      toast('error', t('farm.delete.failed'));
    }
  };

  if (!me) return <p class="loading">{t('common.loading')}</p>;

  if (!me.enabled) {
    return (
      <section class="card farm-login">
        <h1>{t('farm.title')}</h1>
        <p>{t('farm.disabled')}</p>
        <a class="button" href={FARM_URL} target="_blank" rel="noopener">
          {t('farm.openGame')}
        </a>
      </section>
    );
  }

  if (!me.user) return <LoginCard providers={me.providers ?? { discord: true, google: false }} />;

  const records = player?.records ?? [];
  const cooldown = Math.max(0, Math.ceil((cooldownUntil - Date.now()) / 1000));
  const avatar = me.user.avatarUrl;
  const notice = status ? STATUS_NOTICE[status] : undefined;

  return (
    <div class="farm-page">
      <div class="dashboard-top">
        <div class="farm-who">
          {avatar ? <img class="farm-avatar" src={avatar} width="40" height="40" alt="" /> : <span class="farm-avatar" aria-hidden="true" />}
          <div>
            <h1 class="history-title">{t('farm.title')}</h1>
            <p class="muted small">
              {t('farm.loggedInAs', { name: me.user.name })}
              {' · '}
              {player?.fetchedAt ? t('farm.updatedAt', { date: formatDate(player.fetchedAt) }) : t('farm.neverUpdated')}
            </p>
          </div>
        </div>
        <div class="button-row">
          <button type="button" class="button button-primary" onClick={() => void sync(true)} disabled={syncing || cooldown > 0}>
            {syncing ? t('farm.refreshing') : cooldown > 0 ? t('farm.refreshIn', { n: cooldown }) : t('farm.refresh')}
          </button>
          <button type="button" class="button" onClick={() => void logout()}>
            {t('farm.logout')}
          </button>
        </div>
      </div>

      {notice && <p class="notice staleness-warn">{t(notice)}</p>}
      <p class="muted small">{t('farm.window', { days: FARM_RULES.historyDays })}</p>

      {records.length === 0 && status === 'no-data' ? (
        <section class="card empty-state">
          <h2>{t('farm.noData.title')}</h2>
          <p>{me.user.provider === 'google' ? t('farm.noData.google') : t('farm.noData.body')}</p>
          <a class="button" href={FARM_URL} target="_blank" rel="noopener">
            {t('farm.openGame')}
          </a>
        </section>
      ) : records.length === 0 && (syncing || status === null) ? (
        <p class="loading">{t('common.loading')}</p>
      ) : (
        <>
          <PityCard records={records} />
          <StatsCard records={records} />
          <HistoryCard records={records} />
        </>
      )}

      <section class="card" aria-labelledby="farm-data-title">
        <h2 id="farm-data-title" class="card-title">
          {t('farm.delete.title')}
        </h2>
        <p class="small">{t('farm.delete.body')}</p>
        <button type="button" class="button button-danger" onClick={() => void deleteAll()}>
          {t('farm.delete.button')}
        </button>
      </section>
    </div>
  );
}
