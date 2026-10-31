import { createContext } from 'react';
import {
  defaultLanguage, dictionaries, interpolate,
  type Language, type TranslationKey, type TranslationParams,
} from './dictionary';
import { formatSessionDate } from '../lib/format';

export type I18nValue = {
  language: Language;
  setLanguage: (language: Language) => void;
  t: (key: TranslationKey, params?: TranslationParams) => string;
  formatDate: (value: string) => string;
};

// Dùng khi component được render ngoài provider (ví dụ kiểm thử riêng lẻ):
// vẫn giữ mặc định tiếng Việt thay vì làm vỡ giao diện.
export const I18nContext = createContext<I18nValue>({
  language: defaultLanguage,
  setLanguage: () => {},
  t: (key, params) => interpolate(dictionaries.vi[key], params),
  formatDate: (value) => formatSessionDate(value, 'vi'),
});
