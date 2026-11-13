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

// Đường dẫn cố định, không chứa token, username hay mã buổi luyện.
const screenPaths = {
  home: '/',
  practice: '/practice',
  history: '/history',
  profile: '/profile',
} as const satisfies Record<Screen, string>;

export function pathForScreen(screen: Screen): string {
  return screenPaths[screen];
}

/** Đường dẫn lạ hoặc không hợp lệ quay về Trang chủ. */
export function screenFromPath(pathname: string): Screen {
  const normalized = pathname.replace(/\/+$/, '') || '/';
  const matched = screenItems.find((item) => screenPaths[item.id] === normalized);
  return matched?.id ?? 'home';
}
