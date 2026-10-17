import { useRef, useState } from 'preact/hooks';
import type { LuckResult } from '../core/probability';
import { formatNumber, formatPercent, t } from '../i18n';

export function LuckCard({ luck, sitePercentile }: { luck: LuckResult; sitePercentile: number | null }) {
  const [trayOpen, setTrayOpen] = useState(false);
  const cardRef = useRef<HTMLElement>(null);
  const glowRef = useRef<HTMLDivElement>(null);

  const onPointerMove = (e: PointerEvent) => {
    const card = cardRef.current;
    const glow = glowRef.current;
    if (!card || !glow) return;
    const rect = card.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const rotateY = ((x / rect.width) - 0.5) * 8;
    const rotateX = (0.5 - (y / rect.height)) * 8;
    card.style.transform = `perspective(700px) rotateX(${rotateX.toFixed(2)}deg) rotateY(${rotateY.toFixed(2)}deg) scale(0.99)`;
    glow.style.opacity = '1';
    glow.style.background = `radial-gradient(220px circle at ${x}px ${y}px, rgba(229, 169, 60, 0.22), transparent 70%)`;
  };

  const onPointerLeave = () => {
    const card = cardRef.current;
    const glow = glowRef.current;
    if (card) card.style.transform = '';
    if (glow) glow.style.opacity = '0';
  };

  return (
    <div class="luck-card-shell">
      <section
        ref={cardRef}
        class="card luck-card hero-main-card press-tilt-card"
        aria-labelledby="luck-title"
        onPointerMove={onPointerMove}
        onPointerLeave={onPointerLeave}
      >
        <div ref={glowRef} class="glow-layer" aria-hidden="true" />
        <h2 id="luck-title" class="card-title">{t('luck.title')}</h2>
        <div class="luck-body">
          <div class={`tier tier-${luck.tier}`}>{luck.tier}</div>
          <div>
            <p class="luck-name">{t(`luck.tier.${luck.tier}`)}</p>
            <p>{t('luck.beat', { pct: formatPercent(luck.percentile, 0) })}</p>
            {luck.avgPity !== null && luck.expectedAvgPity !== null && (
              <p class="muted">
                {t('luck.avgVsModel', { avg: formatNumber(luck.avgPity, 1), exp: formatNumber(luck.expectedAvgPity, 1) })}
              </p>
            )}
            {luck.winPercentile !== null && (
              <p class="muted">{t('luck.winPct', { pct: formatPercent(luck.winPercentile, 0) })}</p>
            )}
            {sitePercentile !== null && <p>{t('luck.site', { pct: formatPercent(sitePercentile, 0) })}</p>}
            {luck.lowConfidence && <p class="muted small">{t('luck.lowConfidence')}</p>}
          </div>
        </div>
      </section>
      <div class={`card-tray ${trayOpen ? 'is-open' : ''}`}>
        <button type="button" class="card-tray-trigger" aria-expanded={trayOpen} onClick={() => setTrayOpen(!trayOpen)}>
          <span>{t('luck.howTitle')}</span>
          <span class="tray-chevron" aria-hidden="true">{trayOpen ? '⌃' : '⌄'}</span>
        </button>
        <div class="card-tray-body">
          <div class="card-tray-inner">
            <p class="muted small">{t('luck.how')}</p>
          </div>
        </div>
      </div>
    </div>
  );
}
