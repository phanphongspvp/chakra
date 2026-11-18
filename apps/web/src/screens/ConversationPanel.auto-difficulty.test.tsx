import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ConversationPanel } from './ConversationPanel';

const id = '00000000-0000-4000-8000-000000000015';
const topicId = 'ordering-coffee';
const summary = { id, createdAt: '2026-10-21T00:00:00.000Z', topic: topicId, topicTitle: 'Ordering coffee' };
const response = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status });
const page = (items: unknown[], total = items.length) => ({ items, total, nextCursor: null });
const fill = (value = 'Hello!') => fireEvent.change(screen.getByLabelText('Tin nhắn tiếng Anh'), { target: { value } });
const pressed = (name: string) => screen.getByRole('button', { name }).getAttribute('aria-pressed');

describe('tự điều chỉnh độ khó trong buổi luyện', () => {
  it('hiện thông báo khi hệ thống tự đổi mức và hoàn tác về mức cũ', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(response(page([summary])))
      .mockResolvedValueOnce(response({ ...summary, turns: [] }))
      .mockResolvedValueOnce(response({
        turnId: '00000000-0000-4000-8000-000000000016', input: 'Hello!', status: 'replied',
        answer: 'Hi!', difficulty: 'easier', autoAdjustedFrom: 'standard',
      }))
      .mockResolvedValueOnce(response({ ...summary, difficulty: 'standard' }));
    vi.stubGlobal('fetch', fetchMock);
    render(<ConversationPanel newSessionTopicId={topicId} />);

    await screen.findByLabelText('Tin nhắn tiếng Anh');
    fill();
    fireEvent.click(screen.getByRole('button', { name: 'Gửi tin nhắn' }));

    expect(await screen.findByText('Đã tự chuyển sang Dễ hơn cho câu trả lời này.')).toBeTruthy();
    expect(pressed('Dễ hơn')).toBe('true');

    fireEvent.click(screen.getByRole('button', { name: 'Hoàn tác' }));
    await waitFor(() => expect(pressed('Tiêu chuẩn')).toBe('true'));
    expect(screen.queryByText('Đã tự chuyển sang Dễ hơn cho câu trả lời này.')).toBeNull();
    expect(fetchMock.mock.calls[3]?.[0]).toBe(`/api/conversations/${id}/difficulty`);
    expect(fetchMock.mock.calls[3]?.[1]).toMatchObject({ method: 'PATCH', body: JSON.stringify({ difficulty: 'standard' }) });
  });

  it('không hiện thông báo khi lượt trả lời giữ nguyên mức', async () => {
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(response(page([summary])))
      .mockResolvedValueOnce(response({ ...summary, turns: [] }))
      .mockResolvedValueOnce(response({
        turnId: '00000000-0000-4000-8000-000000000016', input: 'Hello!', status: 'replied',
        answer: 'Hi!', difficulty: 'standard', autoAdjustedFrom: null,
      })));
    render(<ConversationPanel newSessionTopicId={topicId} />);

    await screen.findByLabelText('Tin nhắn tiếng Anh');
    fill();
    fireEvent.click(screen.getByRole('button', { name: 'Gửi tin nhắn' }));
    expect(await screen.findByText('Hi!')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Hoàn tác' })).toBeNull();
  });

  it('tắt tự điều chỉnh qua API và báo lại cho phiên đăng nhập', async () => {
    const onSaved = vi.fn();
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(response(page([summary])))
      .mockResolvedValueOnce(response({ ...summary, turns: [] }))
      .mockResolvedValueOnce(response({ autoDifficulty: false }));
    vi.stubGlobal('fetch', fetchMock);
    render(<ConversationPanel newSessionTopicId={topicId} autoDifficulty onAutoDifficultyChange={onSaved} />);

    const toggle = await screen.findByRole('checkbox', { name: 'Tự điều chỉnh độ khó' });
    expect(toggle).toHaveProperty('checked', true);
    fireEvent.click(toggle);

    await waitFor(() => expect(toggle).toHaveProperty('checked', false));
    expect(onSaved).toHaveBeenCalledWith(false);
    expect(fetchMock.mock.calls[2]?.[0]).toBe('/api/preferences');
    expect(fetchMock.mock.calls[2]?.[1]).toMatchObject({ method: 'PATCH', body: JSON.stringify({ autoDifficulty: false }) });
  });

  it('buổi đã kết thúc thì không hiện công tắc tự điều chỉnh', async () => {
    const ended = { ...summary, endedAt: '2026-10-21T00:10:00.000Z' };
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(response(page([ended])))
      .mockResolvedValueOnce(response({ ...ended, turns: [], feedback: null })));
    render(<ConversationPanel newSessionTopicId={topicId} />);

    expect(await screen.findByRole('heading', { level: 1 })).toBeTruthy();
    expect(screen.queryByRole('checkbox', { name: 'Tự điều chỉnh độ khó' })).toBeNull();
  });
});
