import { useState } from 'preact/hooks';
import { t, useLocale } from '../i18n';
import { toast } from '../state/store';

const SCRIPT_PATH = '/scripts/get-gacha-url.ps1';

export function GuidePage() {
  useLocale();
  const origin = typeof location === 'undefined' ? '' : location.origin;
  const oneLiner = `iex (irm '${origin}${SCRIPT_PATH}')`;
  const [tab, setTab] = useState<'pc' | 'mobile'>('pc');

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast('success', t('common.copied'));
    } catch {
      toast('error', t('common.copyFailed'));
    }
  };

  return (
    <div class="page guide">
      <h1>{t('guide.title')}</h1>
      <p>{t('guide.intro')}</p>

      <div class="segmented" role="tablist">
        <button type="button" role="tab" aria-selected={tab === 'pc'} onClick={() => setTab('pc')}>
          {t('guide.pc')}
        </button>
        <button type="button" role="tab" aria-selected={tab === 'mobile'} onClick={() => setTab('mobile')}>
          {t('guide.mobile')}
        </button>
      </div>

      {tab === 'pc' ? (
        <section class="card">
          <ol class="steps">
            <li>{t('guide.pc.1')}</li>
            <li>{t('guide.pc.2')}</li>
            <li>
              {t('guide.pc.3')}
              <div class="code-row">
                <code>{oneLiner}</code>
                <button type="button" class="button button-small" onClick={() => copy(oneLiner)}>
                  {t('common.copy')}
                </button>
              </div>
              <p class="muted small">
                {t('guide.pc.review')}{' '}
                <a href={SCRIPT_PATH} download>
                  {t('guide.pc.download')}
                </a>
              </p>
            </li>
            <li>{t('guide.pc.4')}</li>
          </ol>
          <p class="notice small">{t('guide.pc.note')}</p>
        </section>
      ) : (
        <section class="card">
          <ol class="steps">
            <li>{t('guide.mobile.1')}</li>
            <li>{t('guide.mobile.2')}</li>
            <li>{t('guide.mobile.3')}</li>
            <li>{t('guide.mobile.4')}</li>
            <li>{t('guide.mobile.5')}</li>
          </ol>
          <p class="notice small">{t('guide.mobile.warn')}</p>
        </section>
      )}

      <section class="card">
        <h2 class="card-title">{t('guide.faq')}</h2>
        {[1, 2, 3, 4, 5].map((i) => (
          <details key={i} class="faq">
            <summary>{t(`guide.faq.q${i}`)}</summary>
            <p>{t(`guide.faq.a${i}`)}</p>
          </details>
        ))}
      </section>
    </div>
  );
}
