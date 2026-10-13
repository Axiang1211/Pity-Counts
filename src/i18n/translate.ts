import type { Locale } from '../core/types';
import en from './locales/en.json';
import zhCN from './locales/zh-CN.json';
import zhTW from './locales/zh-TW.json';

/** Dictionaries and a pure lookup (no UI state), usable from core modules and tests. */
export const DICTIONARIES: Record<Locale, Record<string, string>> = { 'zh-TW': zhTW, 'zh-CN': zhCN, en };

export type Params = Record<string, string | number>;

export function translate(locale: Locale, key: string, params?: Params): string {
  const template = DICTIONARIES[locale][key] ?? DICTIONARIES['zh-TW'][key] ?? key;
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (m, name: string) => (name in params ? String(params[name]) : m));
}
