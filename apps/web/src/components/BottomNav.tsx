import { HistoryIcon, HistoryIconFilled, HomeIcon, HomeIconFilled, MicIcon, MicIconFilled, UserIcon, UserIconFilled } from './icons';
import { useI18n } from '../i18n/useI18n';
import { screenLabelKeys, type Screen } from '../app/navigation';

const items = [
  { id: 'home', Icon: HomeIcon, FilledIcon: HomeIconFilled },
  { id: 'practice', Icon: MicIcon, FilledIcon: MicIconFilled },
  { id: 'history', Icon: HistoryIcon, FilledIcon: HistoryIconFilled },
  { id: 'profile', Icon: UserIcon, FilledIcon: UserIconFilled },
] as const satisfies ReadonlyArray<{ id: Screen; Icon: typeof HomeIcon; FilledIcon: typeof HomeIcon }>;

export function BottomNav({ current, onNavigate }: { current: Screen; onNavigate: (screen: Screen) => void }) {
  const { t } = useI18n();

  return (
    <nav className="app-nav" aria-label={t('nav.label')}>
      <div className="app-nav-inner">
        {items.map(({ id, Icon, FilledIcon }) => {
          const ActiveIcon = id === current ? FilledIcon : Icon;
          return (
            <button
              key={id}
              type="button"
              className={`nav-item${id === current ? ' is-active' : ''}${id === 'practice' ? ' nav-item-primary' : ''}`}
              aria-current={id === current ? 'page' : undefined}
              onClick={() => onNavigate(id)}
            >
              <span className="nav-icon"><ActiveIcon /></span>
              <span className="nav-label">{t(screenLabelKeys[id])}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
