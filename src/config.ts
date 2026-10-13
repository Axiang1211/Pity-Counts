/**
 * Build-time switches (Vite env vars, see .env.example). Everything defaults to "off / safe"
 * so a fresh deployment works without any configuration.
 */
const env = import.meta.env;

export const config = {
  /** Public URL printed on share images. */
  siteUrl: (env.VITE_SITE_URL as string | undefined) || (typeof location !== 'undefined' ? location.host : ''),
  /** Google OAuth client id for Drive backups; the feature hides itself when unset. */
  googleClientId: (env.VITE_GOOGLE_CLIENT_ID as string | undefined) || '',
  /** Show the anonymous-statistics opt-in and site-wide comparisons (needs the D1 binding). */
  statsEnabled: env.VITE_STATS_ENABLED !== 'false',
  /**
   * Reserved promotional slot (e.g. Dream's World merchandise). Disabled until there is
   * something to show; see src/components/PromoSlot.tsx.
   */
  promo: {
    enabled: env.VITE_PROMO_ENABLED === 'true',
    url: (env.VITE_PROMO_URL as string | undefined) || '',
  },
} as const;
