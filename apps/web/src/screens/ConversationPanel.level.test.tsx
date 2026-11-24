import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ConversationPanel } from './ConversationPanel';

const id = '00000000-0000-4000-8000-000000000015';
const topicId = 'ordering-coffee';
const summary = { id, createdAt: '2026-10-21T00:00:00.000Z', topic: topicId, topicTitle: 'Ordering coffee' };
const response = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status });
const page = (items: unknown[], total = items.length) => ({ items, total, nextCursor: null });
const pressed = (name: string) => screen.getByRole('button', { name }).getAttribute('aria-pressed');

describe('chọn mức CEFR trong buổi luyện (CHAKRA-149)', () => {
  it('hiện mức A1 mặc định và đổi sang A2 qua API', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(response(page([{ ...summary, level: 'A1' }])))
      .mockResolvedValueOnce(response({ ...summary, level: 'A1', turns: [] }))
      .mockResolvedValueOnce(response({ ...summary, level: 'A2' }));
    vi.stubGlobal('fetch', fetchMock);
    render(<ConversationPanel newSessionTopicId={topicId} />);

    expect(await screen.findByRole('group', { name: 'Mức luyện' })).toBeTruthy();
    expect(pressed('A1')).toBe('true');
    expect(pressed('A2')).toBe('false');
    expect(pressed('B1')).toBe('false');
    // Hai điều khiển độ khó cũ không còn trong màn Luyện tập.
    expect(screen.queryByText('Dễ hơn')).toBeNull();
    expect(screen.queryByText('Tự điều chỉnh độ khó')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'A2' }));
    await waitFor(() => expect(pressed('A2')).toBe('true'));
    expect(pressed('A1')).toBe('false');
    expect(fetchMock.mock.calls[2]?.[0]).toBe(`/api/conversations/${id}/level`);
    expect(fetchMock.mock.calls[2]?.[1]).toMatchObject({
      method: 'PATCH', body: JSON.stringify({ level: 'A2' }),
    });
  });

  it('mở lại buổi hiện đúng mức đã lưu', async () => {
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(response(page([{ ...summary, level: 'B1' }])))
      .mockResolvedValueOnce(response({ ...summary, level: 'B1', turns: [] })));
    render(<ConversationPanel newSessionTopicId={topicId} />);

    expect(await screen.findByRole('group', { name: 'Mức luyện' })).toBeTruthy();
    expect(pressed('B1')).toBe('true');
    expect(pressed('A1')).toBe('false');
  });

  it('khóa các nút trong lúc đang lưu mức mới', async () => {
    let finish: (value: Response) => void = () => undefined;
    const pending = new Promise<Response>((resolve) => { finish = resolve; });
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(response(page([{ ...summary, level: 'A1' }])))
      .mockResolvedValueOnce(response({ ...summary, level: 'A1', turns: [] }))
      .mockReturnValueOnce(pending));
    render(<ConversationPanel newSessionTopicId={topicId} />);
    await screen.findByRole('group', { name: 'Mức luyện' });

    fireEvent.click(screen.getByRole('button', { name: 'B1' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'B1' })).toHaveProperty('disabled', true));
    expect(screen.getByRole('button', { name: 'A1' })).toHaveProperty('disabled', true);

    finish(response({ ...summary, level: 'B1' }));
    await waitFor(() => expect(pressed('B1')).toBe('true'));
    expect(screen.getByRole('button', { name: 'A1' })).toHaveProperty('disabled', false);
  });

  it('buổi đã kết thúc thì chỉ xem, không hiện bộ chọn mức', async () => {
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(response(page([{ ...summary, level: 'A2', endedAt: '2026-10-21T00:10:00.000Z' }])))
      .mockResolvedValueOnce(response({ ...summary, level: 'A2', endedAt: '2026-10-21T00:10:00.000Z', turns: [], feedback: null })));
    render(<ConversationPanel newSessionTopicId={topicId} />);

    expect(await screen.findByRole('heading', { level: 1 })).toBeTruthy();
    expect(screen.queryByRole('group', { name: 'Mức luyện' })).toBeNull();
  });

  it('phản hồi lượt cũ không ghi đè mức đang chọn và modal đổi chủ đề không hiện mức', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(response(page([{ ...summary, level: 'A1' }])))
      .mockResolvedValueOnce(response({ ...summary, level: 'A1', turns: [] }))
      .mockResolvedValueOnce(response({
        turnId: '00000000-0000-4000-8000-000000000016', input: 'Hello!', status: 'replied',
        answer: 'Hi!', level: 'A2',
      }));
    vi.stubGlobal('fetch', fetchMock);
    render(<ConversationPanel newSessionTopicId={topicId} />);

    const input = await screen.findByLabelText('Tin nhắn tiếng Anh');
    fireEvent.change(input, { target: { value: 'Hello!' } });
    fireEvent.click(screen.getByRole('button', { name: 'Gửi tin nhắn' }));
    expect(await screen.findByText('Hi!')).toBeTruthy();
    // Mức trên giao diện chỉ đổi khi người học chọn, không theo phản hồi của lượt.
    expect(pressed('A1')).toBe('true');
    expect(pressed('A2')).toBe('false');

    fireEvent.click(screen.getByRole('button', { name: 'Đổi chủ đề' }));
    expect(await screen.findByRole('dialog', { name: 'Đổi chủ đề buổi luyện' })).toBeTruthy();
    // Mức là thuộc tính của buổi nên danh sách chủ đề không gắn badge mức.
    expect(screen.queryByText(/Trình độ/)).toBeNull();
    expect(screen.getByText('Work and study')).toBeTruthy();
  });
});
