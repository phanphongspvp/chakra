import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { Topic } from '@companion/shared';
import { HomeScreen } from './HomeScreen';

const conversationId = '00000000-0000-4000-8000-000000000015';
const topic: Topic = {
  id: 'ordering-coffee',
  title: 'Ordering coffee',
  description: 'Practise polite requests and simple choices at a café.',
  level: 'A2',
};
const json = (value: unknown) => new Response(JSON.stringify(value));
const page = (items: unknown[], total = items.length) => ({ items, total, nextCursor: null });
const recentProgress = { endedSessions: 1, totalTurns: 3, practiceDays: 1, lastPracticedAt: null };

type FetchOptions = {
  items?: unknown[];
  total?: number;
  progress?: object;
  failList?: boolean;
};

/** Trang chủ đọc danh sách buổi và khung tiến bộ; tách hai đường để test đúng phản hồi. */
function stubFetch(options: FetchOptions = {}) {
  let listCalls = 0;
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url === '/api/progress') return json(options.progress ?? recentProgress);
    if (url.startsWith('/api/conversations')) {
      listCalls += 1;
      if (options.failList && listCalls === 1) return new Response('{}', { status: 500 });
      return json(page(options.items ?? [], options.total));
    }
    throw new Error(`Unexpected request: ${url}`);
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();

describe('Trang chủ', () => {
  it('hiện lời chào, chủ đề và trình độ lấy từ chủ đề thật, cho đổi chủ đề và bắt đầu buổi', async () => {
    stubFetch({ items: [{ id: conversationId, createdAt: '2026-10-21T00:00:00.000Z', topic: topic.id, topicTitle: topic.title }] });
    const onStartPractice = vi.fn().mockResolvedValue(undefined);
    const onRotateTopic = vi.fn();
    render(<HomeScreen durationMinutes={5} onDurationChange={vi.fn()} username="learner_a" topic={{ ...topic, level: 'B1' }} topicState="ready" onRotateTopic={onRotateTopic}
      onReloadTopic={vi.fn()} onStartPractice={onStartPractice} onOpenSession={vi.fn()} />);

    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Chào learner_a');
    expect(screen.getByText('Sẵn sàng cho buổi nói hôm nay?')).toBeTruthy();
    expect(screen.getByText('Chủ đề hôm nay')).toBeTruthy();
    expect(screen.getByText('Trình độ B1')).toBeTruthy();
    expect(screen.queryByText('Trình độ A2')).toBeNull();
    expect(screen.getByText('Ordering coffee')).toBeTruthy();
    expect(screen.getByText(/polite requests/)).toBeTruthy();
    expect(screen.queryByText(/streak|XP|CEFR|mục tiêu 15|điểm phát âm/i)).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Đổi chủ đề' }));
    expect(onRotateTopic).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Bắt đầu buổi nói' }));
    await waitFor(() => expect(onStartPractice).toHaveBeenCalledWith(topic.id, 5));
  });

  it('hiện số buổi đã luyện và ba buổi gần nhất với nút Mở đúng buổi', async () => {
    stubFetch({
      items: [
        { id: '00000000-0000-4000-8000-000000000003', createdAt: '2026-10-21T00:00:00.000Z', topic: 'weekend-plans', topicTitle: 'Weekend plans' },
        { id: '00000000-0000-4000-8000-000000000002', createdAt: '2026-10-20T00:00:00.000Z', topic: 'food-and-drinks', topicTitle: 'Food and drinks' },
        { id: '00000000-0000-4000-8000-000000000001', createdAt: '2026-10-19T00:00:00.000Z', topic: null, topicTitle: null },
      ],
      total: 12,
    });
    const onOpenSession = vi.fn();
    render(<HomeScreen durationMinutes={5} onDurationChange={vi.fn()} username="learner_a" topic={topic} topicState="ready" onRotateTopic={vi.fn()}
      onReloadTopic={vi.fn()} onStartPractice={vi.fn()} onOpenSession={onOpenSession} />);

    expect(await screen.findByText('12 buổi đã luyện')).toBeTruthy();
    expect(screen.getByText('Weekend plans')).toBeTruthy();
    expect(screen.getByText('Food and drinks')).toBeTruthy();
    expect(screen.getByText('Không có chủ đề')).toBeTruthy();

    const meta = screen.getByText(/^Buổi 12 · /);
    expect(meta.textContent).toBe('Buổi 12 · 21 thg 10');
    expect(screen.getByText(/^Buổi 11 · /).textContent).toBe('Buổi 11 · 20 thg 10');
    expect(screen.getByText(/^Buổi 10 · /).textContent).toBe('Buổi 10 · 19 thg 10');

    fireEvent.click(screen.getByRole('button', { name: 'Mở buổi 12' }));
    expect(onOpenSession).toHaveBeenCalledWith('00000000-0000-4000-8000-000000000003', 12);
    fireEvent.click(screen.getByRole('button', { name: 'Mở buổi 10' }));
    expect(onOpenSession).toHaveBeenCalledWith('00000000-0000-4000-8000-000000000001', 10);
  });

  it('hiển thị trạng thái rỗng thật và bắt đầu buổi đầu tiên với chủ đề hôm nay', async () => {
    stubFetch();
    const onStartPractice = vi.fn().mockResolvedValue(undefined);
    render(<HomeScreen durationMinutes={5} onDurationChange={vi.fn()} username="learner_a" topic={topic} topicState="ready" onRotateTopic={vi.fn()}
      onReloadTopic={vi.fn()} onStartPractice={onStartPractice} onOpenSession={vi.fn()} />);

    expect(await screen.findByRole('heading', { name: 'Bạn chưa có buổi nói nào' })).toBeTruthy();
    expect(screen.getByText('Chọn chủ đề hôm nay và nói câu đầu tiên. Chỉ mất vài phút.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Bắt đầu buổi đầu tiên' }));
    await waitFor(() => expect(onStartPractice).toHaveBeenCalledWith(topic.id, 5));
  });

  it('báo lỗi tải danh sách buổi và cho thử lại', async () => {
    const fetchMock = stubFetch({ failList: true });
    render(<HomeScreen durationMinutes={5} onDurationChange={vi.fn()} username="learner_a" topic={topic} topicState="ready" onRotateTopic={vi.fn()}
      onReloadTopic={vi.fn()} onStartPractice={vi.fn()} onOpenSession={vi.fn()} />);

    expect(await screen.findByText('Không tải được dữ liệu.')).toBeTruthy();
    expect(screen.getByText('Kiểm tra kết nối rồi thử lại. Dữ liệu cũ của bạn không bị mất.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));

    expect(await screen.findByRole('heading', { name: 'Bạn chưa có buổi nói nào' })).toBeTruthy();
    expect(fetchMock.mock.calls.filter(([url]) => String(url).startsWith('/api/conversations'))).toHaveLength(2);
  });

  it('báo lỗi tải chủ đề và cho thử lại, không bắt đầu buổi khi chưa có chủ đề', async () => {
    stubFetch();
    const onReloadTopic = vi.fn();
    render(<HomeScreen durationMinutes={5} onDurationChange={vi.fn()} username="learner_a" topic={null} topicState="error" onRotateTopic={vi.fn()}
      onReloadTopic={onReloadTopic} onStartPractice={vi.fn()} onOpenSession={vi.fn()} />);

    expect(await screen.findByText('Không tải được chủ đề hôm nay.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Bắt đầu buổi nói' })).toBeNull();
    expect(screen.queryByText(/^Trình độ/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
    expect(onReloadTopic).toHaveBeenCalledTimes(1);
  });

  it('báo lỗi tạo buổi ngay trong thẻ chủ đề', async () => {
    stubFetch();
    const onStartPractice = vi.fn().mockRejectedValue(new Error('request failed'));
    render(<HomeScreen durationMinutes={5} onDurationChange={vi.fn()} username="learner_a" topic={topic} topicState="ready" onRotateTopic={vi.fn()}
      onReloadTopic={vi.fn()} onStartPractice={onStartPractice} onOpenSession={vi.fn()} />);

    fireEvent.click(screen.getByRole('button', { name: 'Bắt đầu buổi nói' }));
    expect((await screen.findByRole('alert')).textContent).toBe('Không tạo được buổi luyện. Hãy thử lại.');
  });

  it('hiện thẻ quay lại sau 3 ngày nghỉ và bắt đầu buổi 2 phút với chủ đề quen thuộc', async () => {
    stubFetch({
      items: [{ id: conversationId, createdAt: '2026-11-09T08:00:00.000Z', topic: 'weekend-plans', topicTitle: 'Weekend plans' }],
      progress: { endedSessions: 1, totalTurns: 3, practiceDays: 1, lastPracticedAt: daysAgo(3) },
    });
    const onStartPractice = vi.fn().mockResolvedValue(undefined);
    render(<HomeScreen durationMinutes={5} onDurationChange={vi.fn()} username="learner_a" topic={topic} topicState="ready" onRotateTopic={vi.fn()}
      onReloadTopic={vi.fn()} onStartPractice={onStartPractice} onOpenSession={vi.fn()} />);

    const card = await screen.findByRole('region', { name: 'Quay lại nhẹ nhàng' });
    expect(card.textContent).toContain('Bạn đã nghỉ vài ngày. Một buổi 2 phút với chủ đề quen thuộc để bắt đầu lại nhé.');
    // Không dùng streak, điểm số hay số ngày để tạo áp lực.
    expect(card.textContent).not.toMatch(/streak|XP|chuỗi ngày|liên tiếp|điểm/i);

    fireEvent.click(screen.getByRole('button', { name: 'Bắt đầu 2 phút' }));
    await waitFor(() => expect(onStartPractice).toHaveBeenCalledWith('weekend-plans', 2));
  });

  it('không hiện thẻ quay lại khi vừa luyện hoặc chưa có lần luyện nào', async () => {
    const first = stubFetch({
      items: [{ id: conversationId, createdAt: '2026-11-12T08:00:00.000Z', topic: 'weekend-plans', topicTitle: 'Weekend plans' }],
      progress: { endedSessions: 1, totalTurns: 3, practiceDays: 1, lastPracticedAt: daysAgo(1) },
    });
    const view = render(<HomeScreen durationMinutes={5} onDurationChange={vi.fn()} username="learner_a" topic={topic} topicState="ready" onRotateTopic={vi.fn()}
      onReloadTopic={vi.fn()} onStartPractice={vi.fn()} onOpenSession={vi.fn()} />);
    expect(await screen.findByText('Weekend plans')).toBeTruthy();
    expect(screen.queryByRole('region', { name: 'Quay lại nhẹ nhàng' })).toBeNull();
    view.unmount();
    first.mockClear();

    stubFetch({ items: [], progress: { endedSessions: 0, totalTurns: 0, practiceDays: 0, lastPracticedAt: null } });
    render(<HomeScreen durationMinutes={5} onDurationChange={vi.fn()} username="learner_a" topic={topic} topicState="ready" onRotateTopic={vi.fn()}
      onReloadTopic={vi.fn()} onStartPractice={vi.fn()} onOpenSession={vi.fn()} />);
    expect(await screen.findByRole('heading', { name: 'Bạn chưa có buổi nói nào' })).toBeTruthy();
    expect(screen.queryByRole('region', { name: 'Quay lại nhẹ nhàng' })).toBeNull();
  });

  it('bỏ qua thẻ trong ngày và ghi lựa chọn vào trình duyệt', async () => {
    stubFetch({
      items: [{ id: conversationId, createdAt: '2026-11-09T08:00:00.000Z', topic: 'weekend-plans', topicTitle: 'Weekend plans' }],
      progress: { endedSessions: 1, totalTurns: 3, practiceDays: 1, lastPracticedAt: daysAgo(4) },
    });
    render(<HomeScreen durationMinutes={5} onDurationChange={vi.fn()} username="learner_a" topic={topic} topicState="ready" onRotateTopic={vi.fn()}
      onReloadTopic={vi.fn()} onStartPractice={vi.fn()} onOpenSession={vi.fn()} />);

    expect(await screen.findByRole('region', { name: 'Quay lại nhẹ nhàng' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Bỏ qua hôm nay' }));
    expect(screen.queryByRole('region', { name: 'Quay lại nhẹ nhàng' })).toBeNull();
    expect(window.localStorage.getItem('chakra.comebackSkippedOn')).not.toBeNull();
  });
});
