import { useI18n } from '../i18n/useI18n';
import { screenItems, screenLabelKeys, type Screen } from '../app/navigation';

export function BottomNav({ current, onNavigate }: { current: Screen; onNavigate: (screen: Screen) => void }) {
  const { t } = useI18n();

  return (
    <nav className="app-nav" aria-label={t('nav.label')}>
      <div className="app-nav-inner">
        {screenItems.map(({ id, Icon }) => (
          <button
            key={id}
            type="button"
            className={`nav-item${id === current ? ' is-active' : ''}`}
            aria-current={id === current ? 'page' : undefined}
            onClick={() => onNavigate(id)}
          >
            <span className="nav-icon"><Icon /></span>
            <span className="nav-label">{t(screenLabelKeys[id])}</span>
          </button>
        ))}
      </div>
    </nav>
  );
}
