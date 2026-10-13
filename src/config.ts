/**
 * Build-time switches (Vite env vars, see .env.example). Everything defaults to "off / safe"
 * so a fresh deployment works without any configuration.
 */
const env = import.meta.env;

/**
 * Google OAuth 2.0 Web client id for www.pitycounts.app.dreamsworld.top. Client ids are public
 * (they appear in every page that uses Google sign-in), so it lives in the code; the
 * VITE_GOOGLE_CLIENT_ID build variable can still override it.
 */
const GOOGLE_CLIENT_ID = '1074602422748-1e8jcm5uigcn0svlsmnmvote34vgdmmt.apps.googleusercontent.com';

export const config = {
  /** Operator contact shown on /about, /privacy and /terms. */
  contactEmail: 'axianggaming1211@gmail.com',
  /** Public URL printed on share images. */
  siteUrl: (env.VITE_SITE_URL as string | undefined) || 'www.pitycounts.app.dreamsworld.top',
  /** Google OAuth client id for Drive backups; the feature hides itself when unset. */
  googleClientId: (env.VITE_GOOGLE_CLIENT_ID as string | undefined)?.trim() || GOOGLE_CLIENT_ID,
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
