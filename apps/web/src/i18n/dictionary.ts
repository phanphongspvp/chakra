import { en } from './messages.en';
import { vi, type TranslationKey } from './messages.vi';

export type { TranslationKey } from './messages.vi';

export const languages = ['vi', 'en'] as const;
export type Language = (typeof languages)[number];
export type TranslationParams = Record<string, string | number>;

export const dictionaries: Record<Language, Record<TranslationKey, string>> = { vi, en };
export const localeByLanguage: Record<Language, string> = { vi: 'vi-VN', en: 'en-US' };
export const defaultLanguage: Language = 'vi';
export const languageStorageKey = 'chakra.language';

export function isLanguage(value: string | null): value is Language {
  return value !== null && (languages as readonly string[]).includes(value);
}

export function interpolate(template: string, params?: TranslationParams) {
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (match, key: string) => {
    const value = params[key];
    return value === undefined ? match : String(value);
  });
}
