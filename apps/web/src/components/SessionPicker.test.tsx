import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { SessionPicker } from './SessionPicker';

const sessions = [
  { id: 'a', createdAt: '2026-11-10T00:00:00.000Z', topic: 'ordering-coffee', topicTitle: 'Ordering coffee', number: 4 },
  { id: 'b', createdAt: '2026-11-08T00:00:00.000Z', topic: null, topicTitle: null, number: 3 },
];

describe('chọn buổi luyện', () => {
  it('mở danh sách, đọc đúng buổi đã tải và đóng sau khi chọn', () => {
    const onOpenSession = vi.fn();
    render(<SessionPicker sessions={sessions} currentId="a" currentNumber={4} disabled={false} onOpenSession={onOpenSession} />);

    const chip = screen.getByRole('button', { name: 'Buổi 4' });
    expect(chip.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(chip);

    expect(chip.getAttribute('aria-expanded')).toBe('true');
    const options = screen.getAllByRole('button', { name: /^Buổi \d ·/ });
    expect(options.map((option) => option.textContent)).toEqual(['Buổi 4 · 10 thg 11Ordering coffee', 'Buổi 3 · 8 thg 11Không có chủ đề']);

    fireEvent.click(screen.getByRole('button', { name: /^Buổi 3 ·/ }));
    expect(onOpenSession).toHaveBeenCalledWith('b');
    expect(screen.queryByRole('button', { name: /^Buổi 3 ·/ })).toBeNull();
  });

  it('đưa focus vào buổi đang mở và đóng bằng phím Escape', async () => {
    render(<SessionPicker sessions={sessions} currentId="b" currentNumber={3} disabled={false} onOpenSession={vi.fn()} />);

    const chip = screen.getByRole('button', { name: 'Buổi 3' });
    fireEvent.click(chip);
    const current = screen.getByRole('button', { name: /^Buổi 3 ·/ });
    expect(document.activeElement).toBe(current);

    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('button', { name: /^Buổi 3 ·/ })).toBeNull());
    expect(document.activeElement).toBe(chip);
  });

  it('khóa chip khi buổi đang tải hoặc đang gửi', () => {
    render(<SessionPicker sessions={sessions} currentId="a" currentNumber={4} disabled onOpenSession={vi.fn()} />);
    expect((screen.getByRole('button', { name: 'Buổi 4' }) as HTMLButtonElement).disabled).toBe(true);
  });
});
