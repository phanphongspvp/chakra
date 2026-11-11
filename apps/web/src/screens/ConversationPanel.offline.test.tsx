import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ConversationPanel } from './ConversationPanel';

const id = '00000000-0000-4000-8000-000000000015';
const topicId = 'ordering-coffee';
const summary = { id, createdAt: '2026-10-21T00:00:00.000Z', topic: topicId, topicTitle: 'Ordering coffee' };
const turn = { turnId: '00000000-0000-4000-8000-000000000016', input: 'I want a latte.', status: 'replied', answer: 'Would you like it hot?' };
const response = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status });
const page = (items: unknown[], total = items.length) => ({ items, total, nextCursor: null });

function setOnline(value: boolean) {
  Object.defineProperty(navigator, 'onLine', { configurable: true, value });
}

function goOnline() {
  act(() => {
    setOnline(true);
    window.dispatchEvent(new Event('online'));
  });
}

afterEach(() => setOnline(true));

describe('hội thoại khi ngoại tuyến', () => {
  it('hiện băng ngoại tuyến, tắt ghi âm, khóa gửi nhưng vẫn đọc nội dung cũ', async () => {
    setOnline(false);
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(response(page([summary])))
      .mockResolvedValueOnce(response({ ...summary, turns: [turn] }));
    vi.stubGlobal('fetch', fetchMock);
    render(<ConversationPanel newSessionTopicId={topicId} />);

    expect(await screen.findByText('Đang offline')).toBeTruthy();
    expect(screen.getByText(
      'Bạn đang offline. Hội thoại vẫn đọc được, nhưng chưa thể gửi câu trả lời. Hãy kết nối mạng rồi thử lại.',
    )).toBeTruthy();
    expect(screen.getByText('Ghi âm đang tắt')).toBeTruthy();
    expect(screen.getByText('Cần có mạng để ghi âm và gửi.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Nhấn để nói' })).toBeNull();
    expect((screen.getByLabelText('Tin nhắn tiếng Anh') as HTMLInputElement).disabled).toBe(true);
    expect((screen.getByRole('button', { name: 'Gửi tin nhắn' }) as HTMLButtonElement).disabled).toBe(true);
    // Nội dung hội thoại cũ vẫn đọc được khi mất mạng.
    expect(screen.getByText('Would you like it hot?')).toBeTruthy();

    fireEvent.submit(screen.getByLabelText('Tin nhắn tiếng Anh').closest('form')!);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('có mạng lại thì bỏ băng, mở lại điều khiển và không tự gửi', async () => {
    setOnline(false);
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(response(page([summary])))
      .mockResolvedValueOnce(response({ ...summary, turns: [turn] }));
    vi.stubGlobal('fetch', fetchMock);
    render(<ConversationPanel newSessionTopicId={topicId} />);
    await screen.findByText('Ghi âm đang tắt');

    goOnline();

    expect(await screen.findByRole('button', { name: 'Nhấn để nói' })).toBeTruthy();
    expect(screen.queryByText(/Bạn đang offline/)).toBeNull();
    expect((screen.getByLabelText('Tin nhắn tiếng Anh') as HTMLInputElement).disabled).toBe(false);
    expect((screen.getByRole('button', { name: 'Gửi tin nhắn' }) as HTMLButtonElement).disabled).toBe(true);
    // Không tự gửi lại lượt nào khi mạng trở lại.
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('báo đúng lý do khi không tải được hội thoại', async () => {
    setOnline(false);
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
    render(<ConversationPanel newSessionTopicId={topicId} />);

    expect(await screen.findByText('Cần mạng để tải hội thoại. Hãy kết nối lại rồi thử tải lại.')).toBeTruthy();
  });
});
