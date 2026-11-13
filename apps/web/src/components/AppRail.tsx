import { Brand } from './Brand';
import { LanguageToggle } from './LanguageToggle';
import { screenItems, screenLabelKeys, type Screen } from '../app/navigation';
import { useI18n } from '../i18n/useI18n';

type AppRailProps = {
  current: Screen;
  username: string;
  onNavigate: (screen: Screen) => void;
};

/** Rail điều hướng cố định cho desktop từ 1024px; thay header và tab bar mobile. */
export function AppRail({ current, username, onNavigate }: AppRailProps) {
  const { t } = useI18n();

  return (
    <aside className="app-rail">
      <Brand title="Chakra" variant="rail" />
      <nav className="app-rail-nav" aria-label={t('nav.label')}>
        {screenItems.map(({ id, Icon }) => (
          <button
            key={id}
            type="button"
            className={`rail-item${id === current ? ' is-active' : ''}`}
            aria-current={id === current ? 'page' : undefined}
            onClick={() => onNavigate(id)}
          >
            <Icon className="rail-icon" />
            <span>{t(screenLabelKeys[id])}</span>
          </button>
        ))}
      </nav>
      <div className="app-rail-footer">
        <span className="avatar" role="img" aria-label={t('app.accountLabel', { username })}>
          {username.slice(0, 1).toUpperCase()}
        </span>
        <LanguageToggle />
      </div>
    </aside>
  );
}
