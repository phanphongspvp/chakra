import type { TranslationKey } from '../i18n/dictionary';

export type Screen = 'home' | 'practice' | 'history' | 'profile';

export const screenLabelKeys: Record<Screen, TranslationKey> = {
  home: 'nav.home',
  practice: 'nav.practice',
  history: 'nav.history',
  profile: 'nav.profile',
};
