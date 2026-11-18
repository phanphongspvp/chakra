import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ConversationPanel } from './ConversationPanel';

const id = '00000000-0000-4000-8000-000000000015';
const topicId = 'ordering-coffee';
const summary = { id, createdAt: '2026-10-21T00:00:00.000Z', topic: topicId, topicTitle: 'Ordering coffee' };
const response = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status });
const page = (items: unknown[], total = items.length) => ({ items, total, nextCursor: null });
const pressed = (name: string) => screen.getByRole('button', { name }).getAttribute('aria-pressed');

describe('chọn độ khó trong buổi luyện', () => {
  it('hiện mức Tiêu chuẩn mặc định và đổi sang Dễ hơn qua API', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(response(page([summary])))
      .mockResolvedValueOnce(response({ ...summary, turns: [] }))
      .mockResolvedValueOnce(response({ ...summary, difficulty: 'easier' }));
    vi.stubGlobal('fetch', fetchMock);
    render(<ConversationPanel newSessionTopicId={topicId} />);

    expect(await screen.findByRole('group', { name: 'Độ khó' })).toBeTruthy();
    expect(pressed('Tiêu chuẩn')).toBe('true');
    expect(pressed('Dễ hơn')).toBe('false');
    expect(pressed('Khó hơn')).toBe('false');

    fireEvent.click(screen.getByRole('button', { name: 'Dễ hơn' }));
    await waitFor(() => expect(pressed('Dễ hơn')).toBe('true'));
    expect(pressed('Tiêu chuẩn')).toBe('false');
    expect(fetchMock.mock.calls[2]?.[0]).toBe(`/api/conversations/${id}/difficulty`);
    expect(fetchMock.mock.calls[2]?.[1]).toMatchObject({
      method: 'PATCH', body: JSON.stringify({ difficulty: 'easier' }),
    });
  });

  it('mở lại buổi hiện đúng mức đã lưu', async () => {
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(response(page([{ ...summary, difficulty: 'harder' }])))
      .mockResolvedValueOnce(response({ ...summary, difficulty: 'harder', turns: [] })));
    render(<ConversationPanel newSessionTopicId={topicId} />);

    expect(await screen.findByRole('group', { name: 'Độ khó' })).toBeTruthy();
    expect(pressed('Khó hơn')).toBe('true');
    expect(pressed('Tiêu chuẩn')).toBe('false');
  });

  it('khóa các nút trong lúc đang lưu mức mới', async () => {
    let finish: (value: Response) => void = () => undefined;
    const pending = new Promise<Response>((resolve) => { finish = resolve; });
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(response(page([summary])))
      .mockResolvedValueOnce(response({ ...summary, turns: [] }))
      .mockReturnValueOnce(pending));
    render(<ConversationPanel newSessionTopicId={topicId} />);
    await screen.findByRole('group', { name: 'Độ khó' });

    fireEvent.click(screen.getByRole('button', { name: 'Khó hơn' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Khó hơn' })).toHaveProperty('disabled', true));
    expect(screen.getByRole('button', { name: 'Dễ hơn' })).toHaveProperty('disabled', true);

    finish(response({ ...summary, difficulty: 'harder' }));
    await waitFor(() => expect(pressed('Khó hơn')).toBe('true'));
    expect(screen.getByRole('button', { name: 'Dễ hơn' })).toHaveProperty('disabled', false);
  });

  it('buổi đã kết thúc thì chỉ xem, không hiện nút đổi độ khó', async () => {
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(response(page([{ ...summary, endedAt: '2026-10-21T00:10:00.000Z' }])))
      .mockResolvedValueOnce(response({ ...summary, endedAt: '2026-10-21T00:10:00.000Z', turns: [], feedback: null })));
    render(<ConversationPanel newSessionTopicId={topicId} />);

    expect(await screen.findByRole('heading', { level: 1 })).toBeTruthy();
    expect(screen.queryByRole('group', { name: 'Độ khó' })).toBeNull();
  });
});
