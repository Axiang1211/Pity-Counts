import { useState } from 'preact/hooks';
import { href, navigate } from '../components/router';
import { looksLikeGachaUrl, parseGachaUrl } from '../core/authkey';
import { GAME_IDS, type GameId } from '../core/types';
import { parseInterchange, UigfError } from '../core/uigf';
import { t, useLocale } from '../i18n';
import { applyImport, ensureMeta, toast } from '../state/store';
import { useRefetch } from './useRefetch';

export function ImportPage() {
  useLocale();
  const [url, setUrl] = useState('');
  const [dragging, setDragging] = useState(false);
  const [fileBusy, setFileBusy] = useState(false);
  const fetcher = useRefetch();
  let detected: GameId | undefined;
  try {
    detected = url ? parseGachaUrl(url).game : undefined;
  } catch {
    detected = undefined;
  }

  const submitUrl = async (e: Event) => {
    e.preventDefault();
    if (await fetcher.runUrl(url)) {
      setUrl('');
      navigate('dashboard');
    }
  };

  const importFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    setFileBusy(true);
    try {
      const metas = Object.fromEntries(await Promise.all(GAME_IDS.map(async (g) => [g, await ensureMeta(g)] as const)));
      let accounts = 0;
      let added = 0;
      for (const file of Array.from(files)) {
        const parsed = parseInterchange(await file.text(), metas);
        const r = await applyImport(parsed.accounts);
        accounts += r.accounts;
        added += r.added;
      }
      toast('success', t('import.fileDone', { accounts, n: added }));
      navigate('dashboard');
    } catch (err) {
      const code = err instanceof UigfError ? err.code : 'invalid';
      toast('error', t(`uigf.error.${code}`), 8000);
      console.error(err);
    } finally {
      setFileBusy(false);
    }
  };

  return (
    <div class="page">
      <h1>{t('import.title')}</h1>

      <section class="card" aria-labelledby="url-title">
        <h2 id="url-title" class="card-title">{t('import.urlTitle')}</h2>
        <p>
          {t('import.urlBody')} <a href={href('guide')}>{t('import.howToGet')}</a>
        </p>
        <form onSubmit={submitUrl} class="stack">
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
        </form>
        <p class="muted small">{t('import.urlPrivacy')}</p>
      </section>

      <section class="card" aria-labelledby="file-title">
        <h2 id="file-title" class="card-title">{t('import.fileTitle')}</h2>
        <p>{t('import.fileBody')}</p>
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
            accept=".json,application/json"
            multiple
            class="sr-only"
            disabled={fileBusy}
            onChange={(e) => {
              const input = e.target as HTMLInputElement;
              void importFiles(input.files).finally(() => (input.value = ''));
            }}
          />
          <span>{fileBusy ? t('common.loading') : t('import.drop')}</span>
        </label>
      </section>

      <section class="card" aria-labelledby="cloud-title">
        <h2 id="cloud-title" class="card-title">{t('import.cloudTitle')}</h2>
        <p>
          {t('import.cloudBody')} <a href={href('settings')}>{t('nav.settings')}</a>
        </p>
      </section>
    </div>
  );
}
