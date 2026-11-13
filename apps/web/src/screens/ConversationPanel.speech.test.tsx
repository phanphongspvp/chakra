import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ConversationPanel } from './ConversationPanel';

const id = '00000000-0000-4000-8000-000000000018';
const summary = { id, createdAt: '2026-10-29T00:00:00.000Z', topic: 'ordering-coffee', topicTitle: 'Ordering coffee' };
const answered = {
  turnId: '00000000-0000-4000-8000-000000000019',
  input: 'Hello! I would like to practice speaking English.',
  status: 'replied',
  answer: 'Hello! What do you like to do in your free time?',
};
const response = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status });
const page = (items: unknown[], total = items.length) => ({ items, total, nextCursor: null });
const audio = (status = 200) => new Response('RIFF0000WAVE', { status, headers: { 'content-type': 'audio/wav' } });
const speechCalls = (fetchMock: ReturnType<typeof vi.fn>) =>
  fetchMock.mock.calls.filter(([url]) => String(url).includes('/speech')) as [string, RequestInit][];

const setup = async (turns: unknown[] = [answered]) => {
  const fetchMock = vi.fn()
    .mockResolvedValueOnce(response(page([summary])))
    .mockResolvedValueOnce(response({ ...summary, turns }));
  vi.stubGlobal('fetch', fetchMock);
  render(<ConversationPanel newSessionTopicId="ordering-coffee" />);
  await screen.findByLabelText('Tin nhắn tiếng Anh');
  return fetchMock;
};

const play = vi.fn<() => Promise<void>>();
const pause = vi.fn();

beforeEach(() => {
  play.mockReset().mockResolvedValue();
  pause.mockReset();
  Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: vi.fn(() => 'blob:speech') });
  Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: vi.fn() });
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(play);
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(pause);
});

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('phát giọng nói cho câu trả lời', () => {
  it('phát, dừng và phát lại không gọi máy chủ lần hai', async () => {
    const fetchMock = await setup();
    fetchMock.mockResolvedValueOnce(audio());
    fireEvent.click(await screen.findByRole('button', { name: 'Phát' }));
    expect(await screen.findByRole('button', { name: 'Dừng' })).toBeTruthy();
    expect(play).toHaveBeenCalledTimes(1);

    const [url, init] = speechCalls(fetchMock)[0]!;
    expect(url).toBe(`/api/conversations/${id}/turns/${answered.turnId}/speech`);
    expect(init.method).toBe('POST');
    expect(init.credentials).toBe('include');
    expect(init.body).toBe('{}');
    // Khóa API không bao giờ xuất hiện trong giao diện.
    expect(screen.queryByLabelText(/GOOGLE|GEMINI|API_KEY/i)).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Dừng' }));
    expect(pause).toHaveBeenCalled();
    fireEvent.click(await screen.findByRole('button', { name: 'Phát lại' }));
    expect(await screen.findByRole('button', { name: 'Dừng' })).toBeTruthy();
    expect(speechCalls(fetchMock)).toHaveLength(1);
  });

  it('TTS lỗi vẫn giữ câu trả lời văn bản và cho phát lại', async () => {
    const fetchMock = await setup();
    fetchMock.mockResolvedValueOnce(response({}, 502));
    fireEvent.click(await screen.findByRole('button', { name: 'Phát' }));
    expect((await screen.findByRole('alert')).textContent).toContain('Câu trả lời văn bản vẫn có sẵn');
    expect(screen.getByText(answered.answer)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Phát' })).toBeTruthy();
    // Ô nhập vẫn dùng được: lỗi TTS không chặn hội thoại.
    expect((screen.getByLabelText('Tin nhắn tiếng Anh') as HTMLTextAreaElement).disabled).toBe(false);
  });

  it('báo hết hạn mức tạo giọng nói nhưng không mất văn bản', async () => {
    const fetchMock = await setup();
    fetchMock.mockResolvedValueOnce(response({}, 429));
    fireEvent.click(await screen.findByRole('button', { name: 'Phát' }));
    expect((await screen.findByRole('alert')).textContent).toContain('hạn mức tạo giọng nói');
    expect(screen.getByText(answered.answer)).toBeTruthy();
  });

  it('trình duyệt chặn phát thì báo rõ và giữ câu trả lời', async () => {
    const fetchMock = await setup();
    fetchMock.mockResolvedValueOnce(audio());
    play.mockRejectedValueOnce(new DOMException('blocked', 'NotAllowedError'));
    fireEvent.click(await screen.findByRole('button', { name: 'Phát' }));
    expect((await screen.findByRole('alert')).textContent).toContain('Trình duyệt chặn phát âm thanh');
    expect(screen.getByText(answered.answer)).toBeTruthy();
    // Đã tải xong nên lần sau phát lại không gọi máy chủ.
    fireEvent.click(screen.getByRole('button', { name: 'Phát lại' }));
    expect(await screen.findByRole('button', { name: 'Dừng' })).toBeTruthy();
    expect(speechCalls(fetchMock)).toHaveLength(1);
  });

  it('không hiện nút phát cho lượt chưa có câu trả lời', async () => {
    const fetchMock = await setup([{ ...answered, status: 'failed', answer: null }]);
    expect(screen.queryByRole('button', { name: 'Phát' })).toBeNull();
    expect(speechCalls(fetchMock)).toHaveLength(0);
  });
});

describe('phát âm câu ví dụ trong nhận xét', () => {
  const endedAt = '2026-11-11T10:00:00.000Z';
  const done = { status: 'done', reason: null, retryable: false, priority: 'Ưu tiên', explanation: 'Giải thích.', example: 'I went to school yesterday.' };
  const openFeedback = async (feedback: unknown) => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(response(page([summary])))
      .mockResolvedValueOnce(response({ ...summary, endedAt, feedback, turns: [answered] }));
    vi.stubGlobal('fetch', fetchMock);
    render(<ConversationPanel newSessionTopicId="ordering-coffee" />);
    await screen.findByText('Nhận xét đã sẵn sàng');
    return fetchMock;
  };

  it('chỉ gọi máy chủ khi bấm Phát, đúng endpoint của nhận xét, phát lại không gọi lần hai', async () => {
    const fetchMock = await openFeedback(done);
    // Không tự tạo âm thanh khi mở màn nhận xét.
    expect(speechCalls(fetchMock)).toHaveLength(0);
    fetchMock.mockResolvedValueOnce(audio());
    fireEvent.click(screen.getByRole('button', { name: 'Phát' }));
    expect(await screen.findByRole('button', { name: 'Dừng' })).toBeTruthy();
    const [url, init] = speechCalls(fetchMock)[0]!;
    expect(url).toBe(`/api/conversations/${id}/feedback/speech`);
    expect(init.method).toBe('POST');
    expect(init.body).toBe('{}');
    fireEvent.click(screen.getByRole('button', { name: 'Dừng' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Phát lại' }));
    expect(await screen.findByRole('button', { name: 'Dừng' })).toBeTruthy();
    expect(speechCalls(fetchMock)).toHaveLength(1);
  });

  it('lỗi 410 hiện thông báo, giữ câu ví dụ và nút Phát để bấm lại', async () => {
    const fetchMock = await openFeedback(done);
    fetchMock.mockResolvedValueOnce(response({}, 410));
    fireEvent.click(screen.getByRole('button', { name: 'Phát' }));
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByText('I went to school yesterday.')).toBeTruthy();
    fetchMock.mockResolvedValueOnce(audio());
    fireEvent.click(screen.getByRole('button', { name: 'Phát' }));
    expect(await screen.findByRole('button', { name: 'Dừng' })).toBeTruthy();
    expect(speechCalls(fetchMock)).toHaveLength(2);
  });

  it('nhận xét không có câu ví dụ thì không có nút Phát', async () => {
    const failed = { status: 'failed', reason: 'empty', retryable: false, priority: null, explanation: null, example: null };
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(response(page([summary])))
      .mockResolvedValueOnce(response({ ...summary, endedAt, feedback: failed, turns: [answered] }));
    vi.stubGlobal('fetch', fetchMock);
    render(<ConversationPanel newSessionTopicId="ordering-coffee" />);
    await screen.findByRole('alert');
    expect(screen.queryByRole('button', { name: 'Phát' })).toBeNull();
    expect(speechCalls(fetchMock)).toHaveLength(0);
  });
});
