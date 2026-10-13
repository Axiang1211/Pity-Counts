import { useEffect, useState } from 'preact/hooks';
import type { Locale, MetaLang } from '../core/types';
import en from './locales/en.json';
import zhCN from './locales/zh-CN.json';
import zhTW from './locales/zh-TW.json';

export type Dict = typeof zhTW;
export type MessageKey = keyof Dict;

export const DICTIONARIES: Record<Locale, Record<string, string>> = { 'zh-TW': zhTW, 'zh-CN': zhCN, en };
export const LOCALES: { id: Locale; label: string }[] = [
  { id: 'zh-TW', label: '繁體中文' },
  { id: 'zh-CN', label: '简体中文' },
  { id: 'en', label: 'English' },
];

const STORAGE_KEY = 'pc.locale';

export function detectLocale(): Locale {
  try {
    const saved = localStorage.getItem(STORAGE_KEY) as Locale | null;
    if (saved && saved in DICTIONARIES) return saved;
  } catch {
    // ignore
  }
  for (const lang of navigator.languages ?? [navigator.language]) {
    const l = lang.toLowerCase();
    if (/^zh-(tw|hk|mo|hant)/.test(l)) return 'zh-TW';
    if (l.startsWith('zh')) return 'zh-CN';
    if (l.startsWith('en')) return 'en';
  }
  return 'en';
}

let current: Locale = typeof navigator === 'undefined' ? 'zh-TW' : detectLocale();
const listeners = new Set<(l: Locale) => void>();

export function getLocale(): Locale {
  return current;
}

export function setLocale(locale: Locale): void {
  current = locale;
  try {
    localStorage.setItem(STORAGE_KEY, locale);
  } catch {
    // ignore
  }
  document.documentElement.lang = locale;
  listeners.forEach((fn) => fn(locale));
}

export type Params = Record<string, string | number>;

export function translate(locale: Locale, key: string, params?: Params): string {
  const template = DICTIONARIES[locale][key] ?? DICTIONARIES['zh-TW'][key] ?? key;
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (m, name: string) => (name in params ? String(params[name]) : m));
}

export function t(key: MessageKey | string, params?: Params): string {
  return translate(current, key, params);
}

/** Re-render on locale change. */
export function useLocale(): Locale {
  const [locale, set] = useState(current);
  useEffect(() => {
    listeners.add(set);
    return () => void listeners.delete(set);
  }, []);
  return locale;
}

/** Language key for metadata names and the `lang` query sent to the gacha API. */
export function metaLang(locale: Locale): MetaLang {
  return locale === 'zh-TW' ? 'zh-tw' : locale === 'zh-CN' ? 'zh-cn' : 'en';
}

export function apiLang(locale: Locale): string {
  return locale === 'en' ? 'en-us' : metaLang(locale);
}

export function formatNumber(n: number, digits = 0): string {
  return n.toLocaleString(current, { maximumFractionDigits: digits, minimumFractionDigits: digits });
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${formatNumber(n)} B`;
  if (n < 1024 ** 2) return `${formatNumber(n / 1024, 1)} KB`;
  return `${formatNumber(n / 1024 ** 2, 2)} MB`;
}

export function formatPercent(ratio: number, digits = 1): string {
  return `${formatNumber(ratio * 100, digits)}%`;
}

export function formatDate(ms: number): string {
  return new Date(ms).toLocaleString(current, { dateStyle: 'medium', timeStyle: 'short' });
}
