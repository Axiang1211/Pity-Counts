import { href } from '../components/router';
import { ContactSection } from '../components/ContactSection';
import { t, useLocale } from '../i18n';

const FEATURES = 6;

/** 感謝名單 — every outside source the site relies on. */
const CREDITS: { key: string; links: { label: string; href: string }[] }[] = [
  { key: 'data', links: [{ label: 'lgou2w/HoYo.Gacha', href: 'https://github.com/lgou2w/HoYo.Gacha' }] },
  {
    key: 'icons',
    links: [
      { label: 'Genshin Impact Wiki', href: 'https://genshin-impact.fandom.com/wiki/Genshin_Impact_Wiki' },
      { label: 'Honkai: Star Rail Wiki', href: 'https://honkai-star-rail.fandom.com/wiki/Honkai:_Star_Rail_Wiki' },
      { label: 'Zenless Zone Zero Wiki', href: 'https://zenless-zone-zero.fandom.com/wiki/Zenless_Zone_Zero_Wiki' },
    ],
  },
  { key: 'format', links: [{ label: 'UIGF-org', href: 'https://uigf.org' }] },
  { key: 'paimon', links: [{ label: 'Paimon.moe', href: 'https://paimon.moe' }] },
  { key: 'mascot', links: [{ label: 'Dreamsworld', href: 'https://dreamsworld.top' }] },
];

export function AboutPage() {
  useLocale();
  return (
    <div class="page prose">
      <img class="hero-logo" src="/brand/logo-256.webp" srcset="/brand/logo-512.webp 2x" width="160" height="160" alt="Pity Counts" />
      <h1>{t('about.title')}</h1>
      <p>{t('about.intro')}</p>

      <h2>{t('about.featuresTitle')}</h2>
      <ul>
        {Array.from({ length: FEATURES }, (_, i) => (
          <li key={i}>{t(`about.features.${i + 1}`)}</li>
        ))}
      </ul>

      <h2>{t('about.privacyTitle')}</h2>
      <p>
        {t('about.privacyBody')} <a href={href('privacy')}>{t('nav.privacy')}</a>
        {' · '}
        <a href={href('terms')}>{t('nav.terms')}</a>
      </p>

      <h2>{t('about.creditsTitle')}</h2>
      <div class="table-wrap">
        <table class="data-table credits-table">
          <tbody>
            {CREDITS.map((c) => (
              <tr key={c.key}>
                <th scope="row">{t(`about.credits.${c.key}`)}</th>
                <td>
                  {c.links.map((l, i) => (
                    <span key={l.href}>
                      {i > 0 && '、'}
                      <a href={l.href} target="_blank" rel="noopener">
                        {l.label}
                      </a>
                    </span>
                  ))}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h2>{t('about.disclaimerTitle')}</h2>
      <p>{t('about.disclaimer')}</p>
      <ContactSection />
    </div>
  );
}
