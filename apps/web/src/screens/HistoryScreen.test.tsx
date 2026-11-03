import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { HistoryScreen } from './HistoryScreen';

const first = '00000000-0000-4000-8000-000000000015';
const second = '00000000-0000-4000-8000-000000000014';
const json = (value: unknown) => new Response(JSON.stringify(value));

describe('Lịch sử luyện tập', () => {
  it('liệt kê buổi luyện thật và mở đúng buổi được chọn', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json([
      { id: first, createdAt: '2026-10-21T00:00:00.000Z', topic: 'ordering-coffee', topicTitle: 'Ordering coffee' },
      { id: second, createdAt: '2026-10-20T00:00:00.000Z', topic: null, topicTitle: null },
    ])));
    const onOpenSession = vi.fn();
    render(<HistoryScreen onOpenSession={onOpenSession} onStartPractice={vi.fn()} />);

    expect(await screen.findByText('2 buổi luyện')).toBeTruthy();
    expect(screen.getAllByText('Đã lưu')).toHaveLength(2);
    // Buổi mới hiện chủ đề; buổi cũ không có chủ đề vẫn hiển thị được.
    expect(screen.getByText('Ordering coffee')).toBeTruthy();
    expect(screen.getByText('Không có chủ đề')).toBeTruthy();
    const buttons = screen.getAllByRole('button', { name: 'Mở buổi luyện' });
    expect(buttons).toHaveLength(2);
    fireEvent.click(buttons[1]!);
    expect(onOpenSession).toHaveBeenCalledWith(second);
  });

  it('có trạng thái rỗng với nút bắt đầu luyện nói', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json([])));
    const onStartPractice = vi.fn();
    render(<HistoryScreen onOpenSession={vi.fn()} onStartPractice={onStartPractice} />);

    expect(await screen.findByText('Chưa có buổi luyện nào')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Bắt đầu luyện nói' }));
    expect(onStartPractice).toHaveBeenCalledTimes(1);
  });

  it('báo lỗi tải và cho thử lại', async () => {
    const fetchMock = vi.fn()
      .mockRejectedValueOnce(new TypeError('network'))
      .mockResolvedValueOnce(json([]));
    vi.stubGlobal('fetch', fetchMock);
    render(<HistoryScreen onOpenSession={vi.fn()} onStartPractice={vi.fn()} />);

    expect(await screen.findByText('Không tải được lịch sử luyện tập.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
    expect(await screen.findByText('Chưa có buổi luyện nào')).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});
