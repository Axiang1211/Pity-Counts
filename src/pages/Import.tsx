import type { ComponentChildren } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { config } from '../config';
import { href, navigate } from '../components/router';
import { looksLikeGachaUrl, parseGachaUrl } from '../core/authkey';
import { connectWithGoogle, downloadBackup, isConnected, NotConnectedError } from '../core/drive';
import type { ExcelParsed } from '../core/excel';
import { SERVERS, serverById, serverFromUid } from '../core/servers';
import { GAME_IDS, type GameId } from '../core/types';
import { parseInterchange, UigfError } from '../core/uigf';
import { t, useLocale } from '../i18n';
import { applyBackup, applyImport, currentAccount, ensureMeta, getState, setGame, toast, useStore } from '../state/store';
import { useRefetch } from './useRefetch';

type Platform = 'pc' | 'android' | 'ios';
type Method = 'script' | 'capture' | 'file' | 'cloud';

const PREFS_KEY = 'pc.import';
const SCRIPT_PATH = '/scripts/get-gacha-url.ps1';

interface Prefs {
  server?: Partial<Record<GameId, string>>;
  platform?: Platform;
  method?: Method;
}

function readPrefs(): Prefs {
  try {
    return JSON.parse(localStorage.getItem(PREFS_KEY) ?? '{}') as Prefs;
  } catch {
    return {};
  }
}

function writePrefs(p: Prefs): void {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(p));
  } catch {
    // ignore
  }
}

function methodsFor(platform: Platform): Method[] {
  return platform === 'pc' ? ['script', 'capture', 'file', 'cloud'] : ['capture', 'file', 'cloud'];
}

/** Numbered step on the left rail. */
function Step(props: { n: number; title: string; children?: ComponentChildren; plain?: boolean }) {
  return (
    <li class={`step ${props.plain ? 'step-plain' : ''}`}>
      <span class="step-num" aria-hidden="true">
        {props.n}
      </span>
      <div class="step-body">
        <div class="step-title">{props.title}</div>
        {props.children}
      </div>
    </li>
  );
}

function Chips<T extends string>(props: { value: T; options: { id: T; label: string; badge?: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div class="chips" role="radiogroup" aria-label={props.label}>
      {props.options.map((o) => (
        <button key={o.id} type="button" role="radio" aria-checked={props.value === o.id} class="chip-btn" onClick={() => props.onChange(o.id)}>
          {o.label}
          {o.badge && <span class="chip-badge">{o.badge}</span>}
        </button>
      ))}
    </div>
  );
}

export function ImportPage() {
  useLocale();
  const game = useStore((s) => s.game);
  const account = useStore((s) => currentAccount(s, s.game));
  const [prefs, setPrefsState] = useState<Prefs>(readPrefs);
  const setPrefs = (patch: Prefs) => {
    const next = { ...prefs, ...patch, server: { ...prefs.server, ...patch.server } };
    setPrefsState(next);
    writePrefs(next);
  };
  const platform: Platform = prefs.platform ?? 'pc';
  const methods = methodsFor(platform);
  const method: Method = prefs.method && methods.includes(prefs.method) ? prefs.method : methods[0]!;
  const server = serverById(game, prefs.server?.[game] ?? (account ? serverFromUid(game, account.uid)?.id : undefined));
  const [faqOpen, setFaqOpen] = useState(false);

  const gameTerm = t(`imp.history.${game}`);
  let n = 5;
  const next = () => ++n;

  return (
    <div class="page import-page">
      <h1>{t('import.title')}</h1>
      <div class="card import-intro">
        <img src="/brand/mark-128.webp" width="64" height="64" alt="" />
        <div>
          <p class="import-intro-title">{t('imp.intro1')}</p>
          <p class="muted">{t('imp.intro2')}</p>
        </div>
      </div>

      <ol class="stepper">
        <Step n={1} title={t('imp.step.game')}>
          <Chips value={game} label={t('imp.step.game')} options={GAME_IDS.map((g) => ({ id: g, label: t(`game.${g}`) }))} onChange={(g) => setGame(g)} />
        </Step>
        <Step n={2} title={t('imp.step.server')}>
          <select class="server-select" value={server.id} onChange={(e) => setPrefs({ server: { [game]: (e.target as HTMLSelectElement).value } })}>
            {SERVERS[game].map((s) => (
              <option key={s.id} value={s.id}>
                {t(s.nameKey)}
              </option>
            ))}
          </select>
        </Step>
        <Step n={3} title={t('imp.step.faq')}>
          <button type="button" class="button button-small" aria-expanded={faqOpen} onClick={() => setFaqOpen(!faqOpen)}>
            {faqOpen ? t('common.showLess') : t('imp.faqOpen')}
          </button>
          {faqOpen && (
            <div class="faq-inline">
              {[1, 2, 3, 4, 5].map((i) => (
                <details key={i} class="faq">
                  <summary>{t(`guide.faq.q${i}`)}</summary>
                  <p>{t(`guide.faq.a${i}`)}</p>
                </details>
              ))}
            </div>
          )}
        </Step>
        <Step n={4} title={t('imp.step.platform')}>
          <Chips
            value={platform}
            label={t('imp.step.platform')}
            options={(['pc', 'android', 'ios'] as Platform[]).map((p) => ({ id: p, label: t(`imp.platform.${p}`) }))}
            onChange={(p) => setPrefs({ platform: p })}
          />
        </Step>
        <Step n={5} title={t('imp.step.method')}>
          <Chips
            value={method}
            label={t('imp.step.method')}
            options={methods.map((m) => ({ id: m, label: t(`imp.method.${m}`), badge: m === methods[0] ? t('imp.recommended') : undefined }))}
            onChange={(m) => setPrefs({ method: m })}
          />
        </Step>

        {method === 'script' && (
          <>
            <Step plain n={next()} title={t('imp.pc.open', { game: t(`game.${game}`) })} />
            <Step plain n={next()} title={t('imp.pc.history', { where: gameTerm })} />
            <Step plain n={next()} title={t('guide.pc.2')} />
            <Step plain n={next()} title={t('imp.pc.paste')}>
              <ScriptCommand />
            </Step>
            <Step plain n={next()} title={t('imp.pc.enter')} />
            <Step plain n={next()} title={t('imp.paste')}>
              <UrlForm />
            </Step>
          </>
        )}
        {method === 'capture' && (
          <>
            <Step plain n={next()} title={t('guide.mobile.1')} />
            <Step plain n={next()} title={t('imp.cap.open', { where: gameTerm })} />
            <Step plain n={next()} title={t('guide.mobile.3')} />
            <Step plain n={next()} title={t('guide.mobile.4')} />
            <Step plain n={next()} title={t('imp.paste')}>
              <UrlForm />
              <p class="notice small">{t('guide.mobile.warn')}</p>
            </Step>
          </>
        )}
        {method === 'file' && (
          <Step plain n={next()} title={t('imp.file.title')}>
            <FileImport game={game} serverId={server.id} />
          </Step>
        )}
        {method === 'cloud' && (
          <Step plain n={next()} title={t('imp.cloud.title')}>
            <CloudRestore />
          </Step>
        )}
      </ol>
    </div>
  );
}

function ScriptCommand() {
  const origin = typeof location === 'undefined' ? '' : location.origin;
  const command = `iex (irm '${origin}${SCRIPT_PATH}')`;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(command);
      toast('success', t('common.copied'));
    } catch {
      toast('error', t('common.copyFailed'));
    }
  };
  return (
    <>
      <div class="code-row">
        <code>{command}</code>
        <button type="button" class="button button-small" onClick={copy}>
          {t('common.copy')}
        </button>
      </div>
      <p class="muted small">
        {t('guide.pc.review')}{' '}
        <a href={SCRIPT_PATH} download>
          {t('guide.pc.download')}
        </a>
      </p>
    </>
  );
}

function UrlForm() {
  const [url, setUrl] = useState('');
  const fetcher = useRefetch();
  let detected: GameId | undefined;
  try {
    detected = url ? parseGachaUrl(url).game : undefined;
  } catch {
    detected = undefined;
  }
  const submit = async (e: Event) => {
    e.preventDefault();
    if (await fetcher.runUrl(url)) {
      setUrl('');
      navigate('dashboard');
    }
  };
  return (
    <form onSubmit={submit} class="stack">
      <label class="sr-only" for="gacha-url">
        {t('import.urlLabel')}
      </label>
      <textarea
        id="gacha-url"
        rows={4}
        placeholder="https://…getGachaLog?…authkey=…"
        value={url}
        onInput={(e) => setUrl((e.target as HTMLTextAreaElement).value)}
        spellcheck={false}
        autocomplete="off"
      />
      <div class="button-row">
        <button type="submit" class="button button-primary" disabled={!looksLikeGachaUrl(url) || fetcher.busy}>
          {fetcher.busy ? t('import.fetching', { n: fetcher.progress }) : t('import.fetch')}
        </button>
        {detected && <span class="chip">{t('import.detected', { game: t(`game.${detected}`) })}</span>}
      </div>
      <p class="muted small">{t('import.urlPrivacy')}</p>
    </form>
  );
}

/** UIGF / SRGF JSON and Excel (paimon.moe layout or our own export). */
function FileImport({ game, serverId }: { game: GameId; serverId: string }) {
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<ExcelParsed>();
  const [uid, setUid] = useState('');
  const [pendingServer, setPendingServer] = useState(serverId);

  const finish = (accounts: number, added: number) => {
    toast('success', t('import.fileDone', { accounts, n: added }));
    navigate('dashboard');
  };

  const importFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusy(true);
    try {
      const metas = Object.fromEntries(await Promise.all(GAME_IDS.map(async (g) => [g, await ensureMeta(g)] as const)));
      let accounts = 0;
      let added = 0;
      for (const file of Array.from(files)) {
        if (/\.xlsx$/i.test(file.name)) {
          const excel = await import('../core/excel');
          const parsed = excel.parseExcel(new Uint8Array(await file.arrayBuffer()));
          if (!parsed.uid) {
            // paimon.moe files carry no UID: ask, then finish in confirmExcel().
            setPending(parsed);
            const acc = currentAccount(getState(), parsed.game);
            setUid(acc?.uid ?? '');
            setPendingServer(parsed.game === game ? serverId : serverById(parsed.game, undefined).id);
            return;
          }
          const imported = excel.excelToAccount(parsed, parsed.uid, parsed.timezone ?? 8, metas[parsed.game]);
          const r = await applyImport([imported]);
          accounts += r.accounts;
          added += r.added;
          continue;
        }
        const parsed = parseInterchange(await file.text(), metas);
        const r = await applyImport(parsed.accounts);
        accounts += r.accounts;
        added += r.added;
      }
      finish(accounts, added);
    } catch (err) {
      const e = err as { name?: string; code?: string };
      const key = e.name === 'ExcelError' ? `excel.error.${e.code}` : err instanceof UigfError ? `uigf.error.${err.code}` : 'uigf.error.invalid';
      toast('error', t(key), 8000);
      console.error(err);
    } finally {
      setBusy(false);
    }
  };

  const confirmExcel = async (e: Event) => {
    e.preventDefault();
    if (!pending || !/^\d{6,10}$/.test(uid)) return;
    setBusy(true);
    try {
      const excel = await import('../core/excel');
      const tz = serverById(pending.game, pendingServer).timezone;
      const imported = excel.excelToAccount(pending, uid, tz, await ensureMeta(pending.game));
      const r = await applyImport([imported]);
      setPending(undefined);
      finish(r.accounts, r.added);
    } finally {
      setBusy(false);
    }
  };

  if (pending) {
    return (
      <form class="card stack excel-confirm" onSubmit={confirmExcel}>
        <p>{t('imp.file.needUid', { n: pending.rows.length, game: t(`game.${pending.game}`) })}</p>
        <label class="field">
          <span>UID</span>
          <input type="text" inputMode="numeric" pattern="\d{6,10}" required value={uid} onInput={(e) => setUid((e.target as HTMLInputElement).value.trim())} />
        </label>
        <label class="field">
          <span>{t('imp.step.server')}</span>
          <select value={pendingServer} onChange={(e) => setPendingServer((e.target as HTMLSelectElement).value)}>
            {SERVERS[pending.game].map((s) => (
              <option key={s.id} value={s.id}>
                {t(s.nameKey)}
              </option>
            ))}
          </select>
        </label>
        <p class="muted small">{t('imp.file.mergeNote')}</p>
        <div class="button-row">
          <button type="submit" class="button button-primary" disabled={busy || !/^\d{6,10}$/.test(uid)}>
            {t('imp.file.confirm')}
          </button>
          <button type="button" class="button" onClick={() => setPending(undefined)}>
            {t('common.cancel')}
          </button>
        </div>
      </form>
    );
  }

  return (
    <>
      <p class="muted">{t('imp.file.body')}</p>
      <label
        class={`dropzone ${dragging ? 'dropzone-active' : ''}`}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          void importFiles(e.dataTransfer?.files ?? null);
        }}
      >
        <input
          type="file"
          accept=".json,.xlsx,application/json,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          multiple
          class="sr-only"
          disabled={busy}
          onChange={(e) => {
            const input = e.target as HTMLInputElement;
            void importFiles(input.files).finally(() => (input.value = ''));
          }}
        />
        <span>{busy ? t('common.loading') : t('import.drop')}</span>
      </label>
    </>
  );
}

function CloudRestore() {
  const [connected, setConnected] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    void isConnected().then(setConnected);
  }, []);
  if (!config.googleClientId) return <p class="notice small">{t('drive.notConfigured')}</p>;
  const restore = async () => {
    setBusy(true);
    try {
      const payload = await downloadBackup(() => prompt(t('drive.legacyPrompt')));
      if (!payload) return toast('info', t('drive.none'));
      const added = await applyBackup(payload.accounts);
      toast('success', t('drive.restored', { n: added, date: new Date(payload.createdAt).toLocaleString() }));
      navigate('dashboard');
    } catch (err) {
      if (err instanceof NotConnectedError) return connectWithGoogle('restore');
      if ((err as Error).name !== 'AbortError') toast('error', t('drive.error', { msg: (err as Error).message }), 8000);
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <p class="muted">{t('imp.cloud.body')}</p>
      <div class="button-row">
        <button type="button" class="button button-primary" disabled={busy || connected === null} onClick={restore}>
          {busy ? t('common.working') : t('drive.restore')}
        </button>
        <a class="button" href={href('settings')}>
          {t('nav.settings')}
        </a>
      </div>
    </>
  );
}
