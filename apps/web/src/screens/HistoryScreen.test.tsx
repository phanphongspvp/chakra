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

    // Tiêu đề buổi là dòng đầu của mỗi hàng; buổi cũ không có chủ đề vẫn hiển thị được.
    expect(await screen.findByText('Ordering coffee')).toBeTruthy();
    expect(screen.getByText('Không có chủ đề')).toBeTruthy();
    expect(screen.getByText('3 lượt')).toBeTruthy();
    expect(screen.getAllByText('21 thg 10')).toHaveLength(2);
    expect(screen.getAllByText('Chưa kết thúc')).toHaveLength(2);
    expect(screen.getAllByText('Nhận xét: Chưa có')).toHaveLength(2);

    const endedMetric = screen.getByText('Buổi đã kết thúc').closest('.history-metric');
    expect(endedMetric?.textContent).toBe('Buổi đã kết thúc2');
    const turnsMetric = screen.getByText('Tổng số lượt').closest('.history-metric');
    expect(turnsMetric?.textContent).toBe('Tổng số lượt9');
    const daysMetric = screen.getByText('Ngày luyện tập').closest('.history-metric');
    expect(daysMetric?.textContent).toBe('Ngày luyện tập3');
    const lastMetric = screen.getByText('Lần luyện gần nhất').closest('.history-metric');
    expect(lastMetric?.textContent).toBe('Lần luyện gần nhất21 thg 10');
    expect(screen.getByText('Đây là số lần luyện tập, không phải trình độ CEFR hay đánh giá phát âm.')).toBeTruthy();

    const buttons = screen.getAllByRole('button', { name: /Mở buổi/ });
    expect(buttons).toHaveLength(2);
    fireEvent.click(buttons[1]!);
    expect(onOpenSession).toHaveBeenCalledWith(second, 1);
  });

  it('hiện trạng thái đang tải trước khi có dữ liệu', () => {
    vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {})));
    render(<HistoryScreen onOpenSession={vi.fn()} onStartPractice={vi.fn()} />);

    expect(screen.getByText('Đang tải khung tiến bộ…')).toBeTruthy();
    expect(screen.getByText('Đang tải lịch sử…')).toBeTruthy();
  });

  it('tải thêm trang cũ bằng con trỏ và không lặp buổi', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === '/api/progress') return json(progress);
      if (url.includes('cursor=')) {
        return json(page([{ id: older, createdAt: '2026-10-19T00:00:00.000Z', topic: null, topicTitle: 'Weekend plans' }], 3));
      }
      return json(page([
        { id: first, createdAt: '2026-10-21T00:00:00.000Z', topic: null, topicTitle: null },
        { id: second, createdAt: '2026-10-20T00:00:00.000Z', topic: null, topicTitle: null },
      ], 3, second));
    });
    vi.stubGlobal('fetch', fetchMock);
    render(<HistoryScreen onOpenSession={vi.fn()} onStartPractice={vi.fn()} />);

    expect(await screen.findAllByText('Không có chủ đề')).toHaveLength(2);
    expect(screen.queryByText('Weekend plans')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Tải thêm buổi cũ' }));
    expect(await screen.findByText('Weekend plans')).toBeTruthy();
    expect(screen.getAllByRole('button', { name: /Mở buổi/ })).toHaveLength(3);
    expect(screen.queryByRole('button', { name: 'Tải thêm buổi cũ' })).toBeNull();
    // Trang đầu dùng limit 20; trang sau dùng con trỏ của buổi cuối.
    expect(fetchMock.mock.calls.some(([url]) => String(url).includes('?limit=20'))).toBe(true);
    expect(fetchMock.mock.calls.some(([url]) => String(url).includes(`?limit=20&cursor=${second}`))).toBe(true);
  });

  it('báo lỗi tải thêm và giữ nút để thử lại', async () => {
    let listCalls = 0;
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url === '/api/progress') return json(progress);
      listCalls += 1;
      if (listCalls === 2) throw new TypeError('network');
      return json(page([
        { id: first, createdAt: '2026-10-21T00:00:00.000Z', topic: null, topicTitle: 'Ordering coffee' },
      ], 2, first));
    });
    vi.stubGlobal('fetch', fetchMock);
    render(<HistoryScreen onOpenSession={vi.fn()} onStartPractice={vi.fn()} />);

    fireEvent.click(await screen.findByRole('button', { name: 'Tải thêm buổi cũ' }));
    expect(await screen.findByText('Không tải thêm được lịch sử.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Tải thêm buổi cũ' })).toBeTruthy();
  });

  it('hiện trạng thái kết thúc và nhận xét của buổi cũ', async () => {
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
    expect(screen.getByText('Nhận xét: Có góp ý')).toBeTruthy();
    expect(screen.getByText('Nhận xét: Chưa có')).toBeTruthy();
    expect(screen.getByText('Chưa kết thúc')).toBeTruthy();
  });

  it('có trạng thái rỗng với nút bắt đầu luyện nói', async () => {
    vi.stubGlobal('fetch', stubApi(page([], 0), {
      endedSessions: 0, totalTurns: 0, practiceDays: 0, lastPracticedAt: null,
    }));
    const onStartPractice = vi.fn();
    render(<HistoryScreen onOpenSession={vi.fn()} onStartPractice={onStartPractice} />);

    expect(await screen.findByText('Chưa có buổi luyện nào')).toBeTruthy();
    expect(screen.getByText('Chưa có')).toBeTruthy();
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

  it('không chặn danh sách khi khung số liệu lỗi', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input) === '/api/progress') throw new TypeError('network');
      return json(page([{ id: first, createdAt: '2026-10-21T00:00:00.000Z', topic: null, topicTitle: 'Ordering coffee' }]));
    });
    vi.stubGlobal('fetch', fetchMock);
    render(<HistoryScreen onOpenSession={vi.fn()} onStartPractice={vi.fn()} />);

    expect(await screen.findByText('Không tải được khung tiến bộ.')).toBeTruthy();
    expect(await screen.findByText('Ordering coffee')).toBeTruthy();
  });
});
