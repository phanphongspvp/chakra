import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { HistoryProgress } from './HistoryProgress';

const json = (value: unknown) => new Response(JSON.stringify(value));

describe('Số liệu luyện tập', () => {
  it('hiện bốn số liệu thật từ API', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json({
      endedSessions: 4, totalTurns: 12, practiceDays: 3, lastPracticedAt: '2026-11-08T12:00:00.000Z',
    })));

    render(<HistoryProgress />);

    const ended = await screen.findByText('Buổi đã kết thúc');
    expect(ended.closest('.history-metric')?.textContent).toBe('Buổi đã kết thúc4');
    expect(screen.getByText('Tổng số lượt').closest('.history-metric')?.textContent).toBe('Tổng số lượt12');
    expect(screen.getByText('Ngày luyện tập').closest('.history-metric')?.textContent).toBe('Ngày luyện tập3');
    expect(screen.getByText('Lần luyện gần nhất').closest('.history-metric')?.textContent).toBe('Lần luyện gần nhất8 thg 11');
    expect(screen.getByText('Đây là số lần luyện tập, không phải trình độ CEFR hay đánh giá phát âm.')).toBeTruthy();
  });

  it('hiện "Chưa có" khi chưa từng luyện', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json({
      endedSessions: 0, totalTurns: 0, practiceDays: 0, lastPracticedAt: null,
    })));

    render(<HistoryProgress />);

    expect(await screen.findByText('Chưa có')).toBeTruthy();
  });

  it('báo lỗi và tải lại số liệu khi người học thử lại', async () => {
    const fetchMock = vi.fn()
      .mockRejectedValueOnce(new TypeError('network'))
      .mockResolvedValueOnce(json({
        endedSessions: 1, totalTurns: 2, practiceDays: 1, lastPracticedAt: '2026-11-08T12:00:00.000Z',
      }));
    vi.stubGlobal('fetch', fetchMock);

    render(<HistoryProgress />);

    expect(await screen.findByText('Không tải được khung tiến bộ.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));

    expect(await screen.findByText('Tổng số lượt')).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('chỉ liệt kê mốc đã đạt và ghi rõ không phải CEFR', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json({
      endedSessions: 5, totalTurns: 10, practiceDays: 3, lastPracticedAt: '2026-11-08T12:00:00.000Z',
    })));

    render(<HistoryProgress />);

    const list = await screen.findByRole('list', { name: 'Mốc luyện tập' });
    expect(within(list).getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      'Buổi đầu tiên',
      '5 buổi luyện',
      '3 ngày luyện tập',
    ]);
    expect(screen.getByText('Các mốc này đo mức luyện tập, không phải trình độ CEFR hay điểm phát âm.')).toBeTruthy();
  });

  it('nói rõ chưa đạt mốc nào khi chưa có buổi kết thúc', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(json({
      endedSessions: 0, totalTurns: 0, practiceDays: 0, lastPracticedAt: null,
    })));

    render(<HistoryProgress />);

    expect(await screen.findByText('Chưa đạt mốc nào. Mỗi buổi hoàn thành đều được tính.')).toBeTruthy();
    expect(screen.queryByRole('list', { name: 'Mốc luyện tập' })).toBeNull();
  });
});
