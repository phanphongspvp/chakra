import { screenLabels, type Screen } from '../app/navigation';

type AppHeaderProps = {
  current: Screen;
  username: string;
};

export function AppHeader({ current, username }: AppHeaderProps) {
  return (
    <header className="app-header">
      <div className="brand">
        <span className="brand-mark" aria-hidden="true">a</span>
        <span className="brand-copy">
          <span className="brand-kicker">Speaking Companion</span>
          <span className="brand-title">{screenLabels[current]}</span>
        </span>
      </div>
      <span className="avatar" role="img" aria-label={`Tài khoản ${username}`}>
        {username.slice(0, 1).toUpperCase()}
      </span>
    </header>
  );
}
