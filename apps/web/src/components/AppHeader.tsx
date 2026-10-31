import { LanguageToggle } from './LanguageToggle';
import { Brand } from './Brand';
import { useI18n } from '../i18n/useI18n';
import { screenLabelKeys, type Screen } from '../app/navigation';

type AppHeaderProps = {
  current: Screen;
  username: string;
};

export function AppHeader({ current, username }: AppHeaderProps) {
  const { t } = useI18n();

  return (
    <header className="app-header">
      <Brand title={t(screenLabelKeys[current])} />
      <div className="header-actions">
        <LanguageToggle />
        <span className="avatar" role="img" aria-label={t('app.accountLabel', { username })}>
          {username.slice(0, 1).toUpperCase()}
        </span>
      </div>
    </header>
  );
}
