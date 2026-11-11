import type { TranslationKey } from '../i18n/dictionary';
import { HistoryIcon, HomeIcon, MicIcon, UserIcon } from '../components/icons';

export type Screen = 'home' | 'practice' | 'history' | 'profile';

export const screenLabelKeys: Record<Screen, TranslationKey> = {
  home: 'nav.home',
  practice: 'nav.practice',
  history: 'nav.history',
  profile: 'nav.profile',
};

export const screenItems = [
  { id: 'home', Icon: HomeIcon },
  { id: 'practice', Icon: MicIcon },
  { id: 'history', Icon: HistoryIcon },
  { id: 'profile', Icon: UserIcon },
] as const satisfies ReadonlyArray<{ id: Screen; Icon: typeof HomeIcon }>;
