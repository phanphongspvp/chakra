import { useI18n } from '../i18n/useI18n';

export function LanguageToggle() {
  const { language, setLanguage, t } = useI18n();
  const next = language === 'vi' ? 'en' : 'vi';
  const label = next === 'en' ? t('language.switchToEnglish') : t('language.switchToVietnamese');

  return (
    <button
      type="button"
      className="language-toggle"
      aria-label={label}
      title={label}
      onClick={() => setLanguage(next)}
    >
      {next.toUpperCase()}
    </button>
  );
}
