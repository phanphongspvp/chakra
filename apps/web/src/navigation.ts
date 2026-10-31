export type Screen = 'home' | 'practice' | 'history' | 'profile';

export const screenLabels: Record<Screen, string> = {
  home: 'Trang chủ',
  practice: 'Luyện tập',
  history: 'Lịch sử',
  profile: 'Hồ sơ',
};

export function formatSessionDate(value: string) {
  return new Intl.DateTimeFormat('vi-VN', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));
}
