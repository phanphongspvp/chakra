import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ConversationPanel } from './ConversationPanel';

const id = '00000000-0000-4000-8000-000000000015';
const topicId = 'ordering-coffee';
const summary = { id, createdAt: '2026-10-21T00:00:00.000Z', topic: topicId, topicTitle: 'Ordering coffee' };
const response = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status });
const page = (items: unknown[], total = items.length) => ({ items, total, nextCursor: null });

function setOnline(value: boolean) {
  Object.defineProperty(navigator, 'onLine', { configurable: true, value });
}

afterEach(() => setOnline(true));

describe('hội thoại khi ngoại tuyến', () => {
  it('báo cần mạng, khóa gửi/ghi âm và không gọi API gửi lượt', async () => {
    setOnline(false);
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(response(page([summary])))
      .mockResolvedValueOnce(response({ ...summary, turns: [] }));
    vi.stubGlobal('fetch', fetchMock);
    render(<ConversationPanel newSessionTopicId={topicId} />);

    expect(await screen.findByText(/Sẵn sàng luyện tập/)).toBeTruthy();
    expect(screen.getAllByText('Cần mạng để gửi câu trả lời. Câu trả lời chưa được gửi.').length).toBeGreaterThan(0);
    expect((screen.getByRole('button', { name: 'Gửi tin nhắn' }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole('button', { name: 'Nhấn để nói' }) as HTMLButtonElement).disabled).toBe(true);

    const input = screen.getByLabelText('Tin nhắn tiếng Anh');
    fireEvent.change(input, { target: { value: 'Hello!' } });
    fireEvent.submit(input.closest('form')!);

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(screen.getAllByText('Cần mạng để gửi câu trả lời. Câu trả lời chưa được gửi.')).toHaveLength(1);
  });

  it('báo đúng lý do khi không tải được hội thoại', async () => {
    setOnline(false);
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
    render(<ConversationPanel newSessionTopicId={topicId} />);

    expect(await screen.findByText('Cần mạng để tải hội thoại. Hãy kết nối lại rồi thử tải lại.')).toBeTruthy();
  });
});
