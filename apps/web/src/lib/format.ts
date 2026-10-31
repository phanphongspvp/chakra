import { localeByLanguage, type Language } from '../i18n/dictionary';

/**
 * Định dạng ngày giờ dùng chung cho danh sách buổi luyện để Trang chủ,
 * Lịch sử và ô chọn buổi trong Luyện tập hiển thị giống nhau.
 */
export function formatSessionDate(value: string, language: Language = 'vi') {
  return new Intl.DateTimeFormat(localeByLanguage[language], {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value));
}
