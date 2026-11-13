import { GlobeIcon } from './icons';
import { useI18n } from '../i18n/useI18n';

export function LanguageToggle() {
  const { language, setLanguage, t } = useI18n();
  const next = language === 'vi' ? 'en' : 'vi';
  const label = next === 'en' ? t('language.switchToEnglish') : t('language.switchToVietnamese');

  return (
    <button
      type="button"
      className="language-toggle"
      // WCAG 2.5.3: tên truy cập phải chứa nhãn nhìn thấy ("en"/"vi").
      // Không đặt mã ngôn ngữ trong ngoặc: axe bỏ phần ngoặc khi so sánh.
      aria-label={`${label} - ${next}`}
      title={label}
      onClick={() => setLanguage(next)}
    >
      <GlobeIcon className="language-toggle-icon" />
      <span aria-hidden="true">{next.toUpperCase()}</span>
    </button>
  );
}
