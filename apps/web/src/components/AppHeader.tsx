import { screenLabels, type Screen } from '../app/navigation';
import { Brand } from './Brand';

type AppHeaderProps = {
  current: Screen;
  username: string;
};

export function AppHeader({ current, username }: AppHeaderProps) {
  return (
    <header className="app-header">
      <Brand title={screenLabels[current]} />
      <span className="avatar" role="img" aria-label={`Tài khoản ${username}`}>
        {username.slice(0, 1).toUpperCase()}
      </span>
    </header>
  );
}
