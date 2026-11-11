import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { BottomNav } from './BottomNav';

describe('thanh điều hướng dưới', () => {
  it('đánh dấu đúng mục đang mở và không làm nổi bật mục Luyện nói', () => {
    render(<BottomNav current="history" onNavigate={vi.fn()} />);

    const practice = screen.getByRole('button', { name: 'Luyện nói' });
    expect(practice.className).not.toContain('nav-item-primary');
    expect(practice.className).not.toContain('is-active');
    expect(practice.getAttribute('aria-current')).toBeNull();

    const history = screen.getByRole('button', { name: 'Lịch sử' });
    expect(history.className).toContain('is-active');
    expect(history.getAttribute('aria-current')).toBe('page');

    const home = screen.getByRole('button', { name: 'Trang chủ' });
    expect(home.className).not.toContain('is-active');
  });

  it('gọi điều hướng khi chọn mục', () => {
    const onNavigate = vi.fn();
    render(<BottomNav current="home" onNavigate={onNavigate} />);

    fireEvent.click(screen.getByRole('button', { name: 'Lịch sử' }));
    expect(onNavigate).toHaveBeenCalledWith('history');
  });
});
