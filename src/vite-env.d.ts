/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SITE_URL?: string;
  readonly VITE_GOOGLE_CLIENT_ID?: string;
  readonly VITE_STATS_ENABLED?: string;
  readonly VITE_PROMO_ENABLED?: string;
  readonly VITE_PROMO_URL?: string;
  readonly VITE_METADATA_BASE?: string;
}

/** Build id baked in by vite.config.ts ('dev' outside production builds). */
declare const __APP_VERSION__: string;
