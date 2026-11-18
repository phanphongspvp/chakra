import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ConversationPanel } from './ConversationPanel';

const id = '00000000-0000-4000-8000-000000000020';
const summary = { id, createdAt: '2026-10-29T00:00:00.000Z', topic: 'ordering-coffee', topicTitle: 'Ordering coffee' };
const answered = {
  turnId: '00000000-0000-4000-8000-000000000021',
  input: 'Hello! I would like to practice speaking English.',
  status: 'replied',
  answer: 'Hello! What do you like to do in your free time?',
  translation: null,
};
const second = {
  turnId: '00000000-0000-4000-8000-000000000022',
  input: 'I like reading books.',
  status: 'replied',
  answer: 'That sounds interesting. Can you tell me a little more?',
  translation: null,
};
const response = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status });
// Bộ kiểm thử chạy song song nên chờ máy chủ giả lập lâu hơn mặc định 1 giây.
const find = { timeout: 4000 };
const page = (items: unknown[], total = items.length) => ({ items, total, nextCursor: null });
const done = (turnId: string, translation: string) => ({ turnId, status: 'done', translation, retryable: false });
const translationCalls = (fetchMock: ReturnType<typeof vi.fn>) =>
  fetchMock.mock.calls.filter(([url]) => String(url).includes('/translation')) as [string, RequestInit][];

const setup = async (turns: unknown[] = [answered]) => {
  const fetchMock = vi.fn()
    .mockResolvedValueOnce(response(page([summary])))
    .mockResolvedValueOnce(response({ ...summary, turns }));
  vi.stubGlobal('fetch', fetchMock);
  render(<ConversationPanel newSessionTopicId="ordering-coffee" />);
  await screen.findByLabelText('Tin nhắn tiếng Anh', undefined, find);
  return fetchMock;
};

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('dịch câu AI sang tiếng Việt', () => {
  it('bấm Dịch gọi đúng lượt, hiện bản dịch, ẩn rồi hiện lại không gọi máy chủ', async () => {
    const fetchMock = await setup();
    fetchMock.mockResolvedValueOnce(response(done(answered.turnId, 'Xin chào! Bạn thích làm gì khi rảnh?')));
    fireEvent.click(screen.getByRole('button', { name: 'Dịch' }));
    const translation = await screen.findByText('Xin chào! Bạn thích làm gì khi rảnh?', undefined, find);
    expect(translation.getAttribute('lang')).toBe('vi');
    const [url, init] = translationCalls(fetchMock)[0]!;
    expect(url).toBe(`/api/conversations/${id}/turns/${answered.turnId}/translation`);
    expect(init.method).toBe('POST');
    expect(init.body).toBe('{}');
    // Câu tiếng Anh vẫn còn nguyên.
    expect(screen.getByText(answered.answer)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Ẩn bản dịch' }));
    expect(screen.queryByText('Xin chào! Bạn thích làm gì khi rảnh?')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Hiện bản dịch' }));
    expect(screen.getByText('Xin chào! Bạn thích làm gì khi rảnh?')).toBeTruthy();
    // Đã tải trong phiên này nên không gọi lại.
    expect(translationCalls(fetchMock)).toHaveLength(1);
  });

  it('lượt đã có bản dịch đã lưu thì hiện ngay, không gọi máy chủ', async () => {
    const fetchMock = await setup([{ ...answered, translation: 'Xin chào! Bạn thích làm gì khi rảnh?' }]);
    expect(screen.queryByRole('button', { name: 'Dịch' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Hiện bản dịch' }));
    expect(await screen.findByText('Xin chào! Bạn thích làm gì khi rảnh?', undefined, find)).toBeTruthy();
    expect(translationCalls(fetchMock)).toHaveLength(0);
  });

  it('hiện trạng thái đang dịch trong lúc chờ máy chủ', async () => {
    const fetchMock = await setup();
    let finish!: (value: Response) => void;
    fetchMock.mockReturnValueOnce(new Promise<Response>((resolve) => { finish = resolve; }));
    fireEvent.click(screen.getByRole('button', { name: 'Dịch' }));
    expect(await screen.findByText('Đang dịch…', undefined, find)).toBeTruthy();
    finish(response(done(answered.turnId, 'Xin chào!')));
    expect(await screen.findByText('Xin chào!', undefined, find)).toBeTruthy();
  });

  it('lỗi an toàn cho thử lại và lần thử lại hiện bản dịch', async () => {
    const fetchMock = await setup();
    fetchMock.mockResolvedValueOnce(response({ turnId: answered.turnId, status: 'failed', reason: 'provider', translation: null, retryable: true }));
    fireEvent.click(screen.getByRole('button', { name: 'Dịch' }));
    expect((await screen.findByRole('alert', undefined, find)).textContent).toContain('Chưa dịch được câu này');
    fetchMock.mockResolvedValueOnce(response(done(answered.turnId, 'Xin chào!')));
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
    expect(await screen.findByText('Xin chào!', undefined, find)).toBeTruthy();
    expect(translationCalls(fetchMock)).toHaveLength(2);
  });

  it('kết quả chưa xác định chỉ báo rõ, không cho thử lại và không tự gọi lại', async () => {
    const fetchMock = await setup([{ ...second, translation: null }]);
    fetchMock.mockResolvedValueOnce(response({ turnId: second.turnId, status: 'unknown', reason: 'timeout', translation: null, retryable: false }));
    fireEvent.click(screen.getByRole('button', { name: 'Dịch' }));
    expect((await screen.findByRole('alert', undefined, find)).textContent).toContain('không tự thử lại');
    expect(screen.queryByRole('button', { name: 'Thử lại' })).toBeNull();
    expect(translationCalls(fetchMock)).toHaveLength(1);
  });

  it('hết hạn mức báo rõ và giữ nguyên câu trả lời', async () => {
    const fetchMock = await setup();
    fetchMock.mockResolvedValueOnce(response({}, 429));
    fireEvent.click(screen.getByRole('button', { name: 'Dịch' }));
    expect((await screen.findByRole('alert', undefined, find)).textContent).toContain('hạn mức');
    expect(screen.getByText(answered.answer)).toBeTruthy();
    // Vẫn bấm lại được khi hạn mức được làm mới, nhưng không tự gọi lại.
    expect(screen.getByRole('button', { name: 'Thử lại' })).toBeTruthy();
    expect(translationCalls(fetchMock)).toHaveLength(1);
  });

  it('chỉ lượt AI đã trả lời mới có nút Dịch', async () => {
    const fetchMock = await setup([
      { ...answered, status: 'failed', answer: null },
      { ...second, status: 'transcribed', answer: null },
    ]);
    expect(screen.queryByRole('button', { name: 'Dịch' })).toBeNull();
    expect(translationCalls(fetchMock)).toHaveLength(0);
  });

  it('mỗi lượt dịch và hiện bản dịch riêng, không lẫn sang lượt khác', async () => {
    const fetchMock = await setup([answered, second]);
    fetchMock.mockResolvedValueOnce(response(done(answered.turnId, 'Bản dịch câu một.')))
      .mockResolvedValueOnce(response(done(second.turnId, 'Bản dịch câu hai.')));
    const buttons = screen.getAllByRole('button', { name: 'Dịch' });
    fireEvent.click(buttons[0]!);
    expect(await screen.findByText('Bản dịch câu một.', undefined, find)).toBeTruthy();
    expect(screen.queryByText('Bản dịch câu hai.')).toBeNull();
    expect(translationCalls(fetchMock).map(([url]) => url)).toEqual([
      `/api/conversations/${id}/turns/${answered.turnId}/translation`,
    ]);
    fireEvent.click(screen.getAllByRole('button', { name: 'Dịch' })[0]!);
    expect(await screen.findByText('Bản dịch câu hai.', undefined, find)).toBeTruthy();
    expect(translationCalls(fetchMock).map(([url]) => url)).toEqual([
      `/api/conversations/${id}/turns/${answered.turnId}/translation`,
      `/api/conversations/${id}/turns/${second.turnId}/translation`,
    ]);
    expect(screen.getByText('Bản dịch câu một.')).toBeTruthy();
  });
});
