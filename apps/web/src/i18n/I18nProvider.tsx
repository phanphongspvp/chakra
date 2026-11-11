import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  defaultLanguage, dictionaries, interpolate, isLanguage, languageStorageKey,
  type Language, type TranslationKey, type TranslationParams,
} from './dictionary';
import { I18nContext, type I18nValue } from './context';
import { formatSessionDate, formatSessionDay } from '../lib/format';

function readStoredLanguage(): Language {
  try {
    const stored = window.localStorage.getItem(languageStorageKey);
    return isLanguage(stored) ? stored : defaultLanguage;
  } catch {
    return defaultLanguage;
  }
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const [language, setLanguage] = useState<Language>(readStoredLanguage);

  useEffect(() => {
    document.documentElement.lang = language;
    try {
      window.localStorage.setItem(languageStorageKey, language);
    } catch {
      // Chế độ riêng tư hoặc trình duyệt chặn lưu trữ: vẫn dùng ngôn ngữ trong phiên.
    }
  }, [language]);

  const t = useCallback(
    (key: TranslationKey, params?: TranslationParams) => interpolate(dictionaries[language][key], params),
    [language],
  );
  const formatDate = useCallback((value: string) => formatSessionDate(value, language), [language]);
  const formatDay = useCallback((value: string) => formatSessionDay(value, language), [language]);

  const value = useMemo<I18nValue>(
    () => ({ language, setLanguage, t, formatDate, formatDay }),
    [language, t, formatDate, formatDay],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}
