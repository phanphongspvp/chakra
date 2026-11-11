import { createContext } from 'react';
import {
  defaultLanguage, dictionaries, interpolate,
  type Language, type TranslationKey, type TranslationParams,
} from './dictionary';
import { formatSessionDate, formatSessionDay } from '../lib/format';

export type I18nValue = {
  language: Language;
  setLanguage: (language: Language) => void;
  t: (key: TranslationKey, params?: TranslationParams) => string;
  formatDate: (value: string) => string;
  /** Ngày ngắn cho danh sách gần đây, ví dụ "8 thg 11". */
  formatDay: (value: string) => string;
};

// Dùng khi component được render ngoài provider (ví dụ kiểm thử riêng lẻ):
// vẫn giữ ngôn ngữ mặc định thay vì làm vỡ giao diện. Luôn đọc từ
// `defaultLanguage` để chuỗi, ngày và trường `language` không lệch nhau khi
// đổi mặc định.
export const I18nContext = createContext<I18nValue>({
  language: defaultLanguage,
  setLanguage: () => {},
  t: (key, params) => interpolate(dictionaries[defaultLanguage][key], params),
  formatDate: (value) => formatSessionDate(value, defaultLanguage),
  formatDay: (value) => formatSessionDay(value, defaultLanguage),
});
