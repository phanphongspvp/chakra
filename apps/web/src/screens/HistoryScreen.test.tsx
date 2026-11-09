import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { HistoryScreen } from './HistoryScreen';

const first = '00000000-0000-4000-8000-000000000015';
const second = '00000000-0000-4000-8000-000000000014';
const older = '00000000-0000-4000-8000-000000000013';
const json = (value: unknown) => new Response(JSON.stringify(value));
const page = (items: unknown[], total = items.length, nextCursor: string | null = null) => ({ items, total, nextCursor });
const progress = {
  endedSessions: 2, totalTurns: 9, practiceDays: 3, lastPracticedAt: '2026-10-21T00:00:00.000Z',
};

function stubApi(conversations: unknown, progressValue: unknown = progress) {
  return vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url === '/api/progress') return json(progressValue);
    return json(conversations);
  });
}

describe('Lịch sử luyện tập', () => {
  it('liệt kê buổi luyện thật, số liệu và mở đúng buổi được chọn', async () => {
    const fetchMock = stubApi(page([
      {
        id: first, createdAt: '2026-10-21T00:00:00.000Z', topic: 'ordering-coffee', topicTitle: 'Ordering coffee',
        endedAt: null, turnCount: 3, feedbackStatus: null,
      },
      { id: second, createdAt: '2026-10-20T00:00:00.000Z', topic: null, topicTitle: null },
    ]));
    vi.stubGlobal('fetch', fetchMock);
    const onOpenSession = vi.fn();
    render(<HistoryScreen onOpenSession={onOpenSession} onStartPractice={vi.fn()} />);

    expect(await screen.findByText('2 buổi luyện')).toBeTruthy();
    // Buổi mới hiện chủ đề và số lượt; buổi cũ không có chủ đề vẫn hiển thị được.
    expect(screen.getByText('Ordering coffee')).toBeTruthy();
    expect(screen.getByText('Không có chủ đề')).toBeTruthy();
    expect(screen.getByText(/3 lượt/)).toBeTruthy();
    expect(screen.getAllByText('Chưa kết thúc')).toHaveLength(2);

    const progressMetric = screen.getByText('Buổi đã kết thúc').closest('.progress-metric');
    expect(progressMetric?.textContent).toBe('Buổi đã kết thúc2');
    expect(screen.getByText('Đây là mức luyện tập tính từ dữ liệu đã lưu, không phải điểm CEFR hay kết luận trình độ.')).toBeTruthy();

    const buttons = screen.getAllByRole('button', { name: 'Mở buổi luyện' });
    expect(buttons).toHaveLength(2);
    fireEvent.click(buttons[1]!);
    expect(onOpenSession).toHaveBeenCalledWith(second, 1);
  });

  it('tải thêm trang cũ bằng con trỏ và không lặp buổi', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === '/api/progress') return json(progress);
      if (url.includes('cursor=')) {
        return json(page([{ id: older, createdAt: '2026-10-19T00:00:00.000Z', topic: null, topicTitle: null }], 3));
      }
      return json(page([
        { id: first, createdAt: '2026-10-21T00:00:00.000Z', topic: null, topicTitle: null },
        { id: second, createdAt: '2026-10-20T00:00:00.000Z', topic: null, topicTitle: null },
      ], 3, second));
    });
    vi.stubGlobal('fetch', fetchMock);
    render(<HistoryScreen onOpenSession={vi.fn()} onStartPractice={vi.fn()} />);

    expect(await screen.findByText('3 buổi luyện')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Tải thêm buổi cũ' }));
    expect(await screen.findByText('Buổi 1')).toBeTruthy();
    expect(screen.getAllByRole('button', { name: 'Mở buổi luyện' })).toHaveLength(3);
    expect(screen.queryByRole('button', { name: 'Tải thêm buổi cũ' })).toBeNull();
    // Trang đầu dùng limit 20; trang sau dùng con trỏ của buổi cuối.
    expect(fetchMock.mock.calls.some(([url]) => String(url).includes(`?limit=20`))).toBe(true);
    expect(fetchMock.mock.calls.some(([url]) => String(url).includes(`?limit=20&cursor=${second}`))).toBe(true);
  });

  it('hiện trạng thái kết thúc và góp ý của buổi cũ', async () => {
    vi.stubGlobal('fetch', stubApi(page([
      {
        id: first, createdAt: '2026-10-21T00:00:00.000Z', topic: 'ordering-coffee', topicTitle: 'Ordering coffee',
        endedAt: '2026-10-21T00:10:00.000Z', turnCount: 4, feedbackStatus: 'done',
      },
      {
        id: second, createdAt: '2026-10-20T00:00:00.000Z', topic: null, topicTitle: null,
        endedAt: null, turnCount: 1, feedbackStatus: null,
      },
    ])));
    render(<HistoryScreen onOpenSession={vi.fn()} onStartPractice={vi.fn()} />);

    expect(await screen.findByText('Đã kết thúc')).toBeTruthy();
    expect(screen.getByText('Có góp ý')).toBeTruthy();
    expect(screen.getByText('Chưa kết thúc')).toBeTruthy();
  });

  it('có trạng thái rỗng với nút bắt đầu luyện nói', async () => {
    vi.stubGlobal('fetch', stubApi(page([], 0), {
      endedSessions: 0, totalTurns: 0, practiceDays: 0, lastPracticedAt: null,
    }));
    const onStartPractice = vi.fn();
    render(<HistoryScreen onOpenSession={vi.fn()} onStartPractice={onStartPractice} />);

    expect(await screen.findByText('Chưa có buổi luyện nào')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Bắt đầu luyện nói' }));
    expect(onStartPractice).toHaveBeenCalledTimes(1);
  });

  it('báo lỗi tải lịch sử và cho thử lại', async () => {
    let listCalls = 0;
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === '/api/progress') return json(progress);
      listCalls += 1;
      if (listCalls === 1) throw new TypeError('network');
      return json(page([]));
    });
    vi.stubGlobal('fetch', fetchMock);
    render(<HistoryScreen onOpenSession={vi.fn()} onStartPractice={vi.fn()} />);

    expect(await screen.findByText('Không tải được lịch sử luyện tập.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
    expect(await screen.findByText('Chưa có buổi luyện nào')).toBeTruthy();
    expect(listCalls).toBe(2);
  });

  it('không chặn danh sách khi khung tiến bộ lỗi', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input) === '/api/progress') throw new TypeError('network');
      return json(page([{ id: first, createdAt: '2026-10-21T00:00:00.000Z', topic: null, topicTitle: null }]));
    });
    vi.stubGlobal('fetch', fetchMock);
    render(<HistoryScreen onOpenSession={vi.fn()} onStartPractice={vi.fn()} />);

    expect(await screen.findByText('Không tải được khung tiến bộ.')).toBeTruthy();
    expect(await screen.findByText('1 buổi luyện')).toBeTruthy();
  });
});
