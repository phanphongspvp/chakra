import { HistoryIcon, HomeIcon, MicIcon, UserIcon } from './icons';
import type { Screen } from '../app/navigation';

const items = [
  { id: 'home', label: 'Trang chủ', Icon: HomeIcon },
  { id: 'practice', label: 'Luyện tập', Icon: MicIcon },
  { id: 'history', label: 'Lịch sử', Icon: HistoryIcon },
  { id: 'profile', label: 'Hồ sơ', Icon: UserIcon },
] as const satisfies ReadonlyArray<{ id: Screen; label: string; Icon: typeof HomeIcon }>;

export function BottomNav({ current, onNavigate }: { current: Screen; onNavigate: (screen: Screen) => void }) {
  return (
    <nav className="app-nav" aria-label="Điều hướng chính">
      <div className="app-nav-inner">
        {items.map(({ id, label, Icon }) => (
          <button
            key={id}
            type="button"
            className={`nav-item${id === current ? ' is-active' : ''}${id === 'practice' ? ' nav-item-primary' : ''}`}
            aria-current={id === current ? 'page' : undefined}
            onClick={() => onNavigate(id)}
          >
            <span className="nav-icon"><Icon /></span>
            <span className="nav-label">{label}</span>
          </button>
        ))}
      </div>
    </nav>
  );
}
