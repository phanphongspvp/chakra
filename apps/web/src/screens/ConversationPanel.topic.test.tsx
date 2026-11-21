import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ConversationPanel } from './ConversationPanel';

const id = '00000000-0000-4000-8000-000000000021';
const topicId = 'ordering-coffee';
const summary = { id, createdAt: '2026-10-22T00:00:00.000Z', topic: topicId, topicTitle: 'Ordering coffee' };
const response = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status });
const page = (items: unknown[], total = items.length) => ({ items, total, nextCursor: null });
const openPanel = async (detail: object = { ...summary, turns: [] }) => {
  const fetchMock = vi.fn()
    .mockResolvedValueOnce(response(page([summary])))
    .mockResolvedValueOnce(response(detail));
  vi.stubGlobal('fetch', fetchMock);
  render(<ConversationPanel newSessionTopicId={topicId} />);
  await screen.findByRole('heading', { name: 'Ordering coffee' });
  return fetchMock;
};

describe('đổi chủ đề trong buổi luyện', () => {
  it('mở hộp, chọn chủ đề mới và cập nhật tiêu đề đầu màn', async () => {
    const fetchMock = await openPanel();
    fetchMock.mockResolvedValueOnce(response({ ...summary, topic: 'travel-plans', topicTitle: 'Travel plans' }));

    fireEvent.click(screen.getByRole('button', { name: 'Đổi chủ đề' }));
    expect(screen.getByRole('dialog', { name: 'Đổi chủ đề buổi luyện' })).toBeTruthy();
    expect((screen.getByRole('radio', { name: /Ordering coffee/ }) as HTMLInputElement).checked).toBe(true);
    expect(screen.getByText('Đang dùng')).toBeTruthy();

    fireEvent.click(screen.getByRole('radio', { name: /Travel plans/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận đổi' }));

    await waitFor(() => expect(screen.getByRole('heading', { name: 'Travel plans' })).toBeTruthy());
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(fetchMock.mock.calls[2]?.[0]).toBe(`/api/conversations/${id}/topic`);
    expect(fetchMock.mock.calls[2]?.[1]).toMatchObject({
      method: 'PATCH', body: JSON.stringify({ topicId: 'travel-plans' }),
    });
  });

  it('hủy thì không gọi API và giữ nguyên bản nháp', async () => {
    const fetchMock = await openPanel();
    fireEvent.change(screen.getByLabelText('Tin nhắn tiếng Anh'), { target: { value: 'I am drafting a reply.' } });

    fireEvent.click(screen.getByRole('button', { name: 'Đổi chủ đề' }));
    fireEvent.click(screen.getByRole('radio', { name: /Free-time hobbies/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Hủy' }));

    expect(screen.queryByRole('dialog')).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect((screen.getByLabelText('Tin nhắn tiếng Anh') as HTMLInputElement).value).toBe('I am drafting a reply.');
    expect(screen.getByRole('heading', { name: 'Ordering coffee' })).toBeTruthy();
  });

  it('không cho xác nhận khi vẫn chọn chủ đề hiện tại', async () => {
    await openPanel();
    fireEvent.click(screen.getByRole('button', { name: 'Đổi chủ đề' }));
    expect(screen.getByRole('button', { name: 'Xác nhận đổi' })).toHaveProperty('disabled', true);
    fireEvent.click(screen.getByRole('radio', { name: /Free-time hobbies/ }));
    expect(screen.getByRole('button', { name: 'Xác nhận đổi' })).toHaveProperty('disabled', false);
  });

  it('buổi đã kết thúc hiện thông báo khi server từ chối đổi chủ đề', async () => {
    const fetchMock = await openPanel();
    fetchMock.mockResolvedValueOnce(response({ message: 'Buổi đã kết thúc.' }, 409));

    fireEvent.click(screen.getByRole('button', { name: 'Đổi chủ đề' }));
    fireEvent.click(screen.getByRole('radio', { name: /Free-time hobbies/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận đổi' }));

    expect(await screen.findByRole('alert')).toHaveProperty('textContent', 'Buổi đã kết thúc nên không đổi được chủ đề.');
    expect(screen.getByRole('heading', { name: 'Ordering coffee' })).toBeTruthy();
  });

  it('buổi đã kết thúc thì chỉ xem, không hiện nút đổi chủ đề', async () => {
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(response(page([{ ...summary, endedAt: '2026-10-22T00:10:00.000Z' }])))
      .mockResolvedValueOnce(response({
        ...summary, endedAt: '2026-10-22T00:10:00.000Z', turns: [], feedback: null,
      })));
    render(<ConversationPanel newSessionTopicId={topicId} />);
    await screen.findByRole('heading', { name: 'Nhận xét buổi nói' });
    expect(screen.queryByRole('button', { name: 'Đổi chủ đề' })).toBeNull();
    expect(screen.queryByRole('group', { name: 'Độ khó' })).toBeNull();
  });
});
