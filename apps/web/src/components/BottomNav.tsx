import { HistoryIcon, HomeIcon, MicIcon, UserIcon } from './icons';
import { useI18n } from '../i18n/useI18n';
import { screenLabelKeys, type Screen } from '../app/navigation';

const items = [
  { id: 'home', Icon: HomeIcon },
  { id: 'practice', Icon: MicIcon },
  { id: 'history', Icon: HistoryIcon },
  { id: 'profile', Icon: UserIcon },
] as const satisfies ReadonlyArray<{ id: Screen; Icon: typeof HomeIcon }>;

export function BottomNav({ current, onNavigate }: { current: Screen; onNavigate: (screen: Screen) => void }) {
  const { t } = useI18n();

  return (
    <nav className="app-nav" aria-label={t('nav.label')}>
      <div className="app-nav-inner">
        {items.map(({ id, Icon }) => (
          <button
            key={id}
            type="button"
            className={`nav-item${id === current ? ' is-active' : ''}${id === 'practice' ? ' nav-item-primary' : ''}`}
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
