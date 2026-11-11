import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { I18nProvider } from '../i18n/I18nProvider';
import { AppRail } from './AppRail';

function renderRail(current: 'home' | 'practice' | 'history' | 'profile' = 'history') {
  const onNavigate = vi.fn();
  render(
    <I18nProvider>
      <AppRail current={current} username="learner_a" onNavigate={onNavigate} />
    </I18nProvider>,
  );
  return { onNavigate };
}

describe('rail điều hướng desktop', () => {
  it('hiển thị đủ bốn mục, avatar và nút đổi ngôn ngữ', () => {
    renderRail();

    const rail = screen.getByRole('complementary');
    expect(rail.className).toContain('app-rail');
    const nav = within(rail).getByRole('navigation', { name: 'Điều hướng chính' });
    for (const name of ['Trang chủ', 'Luyện nói', 'Lịch sử', 'Hồ sơ']) {
      expect(within(nav).getByRole('button', { name })).toBeTruthy();
    }
    expect(within(rail).getByRole('img', { name: 'Tài khoản learner_a' })).toBeTruthy();
    expect(within(rail).getByRole('button', { name: 'Chuyển sang tiếng Anh - en' })).toBeTruthy();
  });

  it('đánh dấu mục đang mở và gọi điều hướng khi chọn mục khác', () => {
    const { onNavigate } = renderRail('history');
    const active = screen.getByRole('button', { name: 'Lịch sử' });
    expect(active.getAttribute('aria-current')).toBe('page');

    fireEvent.click(screen.getByRole('button', { name: 'Hồ sơ' }));
    expect(onNavigate).toHaveBeenCalledWith('profile');
  });
});
