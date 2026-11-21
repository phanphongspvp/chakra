import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ConversationPanel } from './ConversationPanel';

const id = '00000000-0000-4000-8000-000000000015';
const olderId = '00000000-0000-4000-8000-000000000014';
const oldestId = '00000000-0000-4000-8000-000000000013';
const topicId = 'ordering-coffee';
const summary = { id, createdAt: '2026-10-21T00:00:00.000Z', topic: topicId, topicTitle: 'Ordering coffee' };
const older = { id: olderId, createdAt: '2026-10-20T00:00:00.000Z', topic: null, topicTitle: null };
const oldest = { id: oldestId, createdAt: '2026-10-19T00:00:00.000Z', topic: null, topicTitle: null };
const cursorId = '00000000-0000-4000-8000-000000000099';
const response = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status });
const page = (items: unknown[], total = items.length, nextCursor: string | null = null) => ({ items, total, nextCursor });
const detail = (value: object) => ({ ...summary, turns: [], note: null, ...value });
const turn = {
  turnId: '00000000-0000-4000-8000-000000000016', input: 'Hello!', status: 'replied', answer: 'Hi there.',
};

/** jsdom không có matchMedia; giả lập màn hình desktop để render bố cục ba cột. */
function stubDesktop() {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('1024px'),
    media: query,
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }));
}

describe('luyện tập trên desktop', () => {
  it('dựng ba cột: danh sách buổi, hội thoại và cột gợi ý/ghi chú', async () => {
    stubDesktop();
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(response(page([summary])))
      .mockResolvedValueOnce(response(detail({ turns: [turn] }))));
    const { container } = render(<ConversationPanel newSessionTopicId={topicId} />);

    expect(await screen.findByRole('heading', { level: 2, name: 'Các buổi' })).toBeTruthy();
    expect(screen.getByRole('heading', { level: 2, name: 'Gợi ý' })).toBeTruthy();
    expect(screen.getByRole('heading', { level: 2, name: 'Ghi chú' })).toBeTruthy();
    expect(container.querySelector('.practice-layout')).not.toBeNull();

    const row = screen.getByRole('button', { name: /^Buổi 1 ·/ });
    expect(row.getAttribute('aria-current')).toBe('true');
    expect(within(row).getByText('Đang mở')).toBeTruthy();
    // Desktop dùng danh sách cố định bên trái thay cho chip chọn buổi trong header.
    expect(screen.queryByRole('button', { name: 'Buổi 1' })).toBeNull();

    const box = screen.getByLabelText('Câu trả lời của bạn (tiếng Anh)');
    expect(box.tagName).toBe('TEXTAREA');
    expect((box as HTMLTextAreaElement).rows).toBe(3);
    expect(screen.getByText('Từ vựng')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Buổi mới' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Tải lại hội thoại' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Kết thúc' })).toBeTruthy();
  });

  it('không có nút thu gọn bảng nhập trên desktop', async () => {
    stubDesktop();
    window.localStorage.setItem('chakra.practice-dock-collapsed', '1');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(response(page([summary])))
      .mockResolvedValueOnce(response(detail({ turns: [] }))));
    render(<ConversationPanel newSessionTopicId={topicId} />);

    expect(await screen.findByLabelText('Câu trả lời của bạn (tiếng Anh)')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Thu gọn bảng nhập' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Mở rộng bảng nhập' })).toBeNull();
  });

  it('chọn buổi trong danh sách bên trái và giữ bản nháp đang gõ', async () => {
    stubDesktop();
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(response(page([summary, older])))
      .mockResolvedValueOnce(response(detail({ turns: [] })))
      .mockResolvedValueOnce(response({
        ...older,
        turns: [{ turnId: '00000000-0000-4000-8000-000000000016', input: 'Old message', status: 'replied', answer: 'Old answer.' }],
        note: null,
      }));
    vi.stubGlobal('fetch', fetchMock);
    render(<ConversationPanel newSessionTopicId={topicId} />);
    await screen.findByRole('heading', { level: 2, name: 'Các buổi' });

    fireEvent.change(screen.getByLabelText('Câu trả lời của bạn (tiếng Anh)'), { target: { value: 'Draft for later' } });
    fireEvent.click(screen.getByRole('button', { name: /^Buổi 1 ·/ }));

    expect(await screen.findByText('Old answer.')).toBeTruthy();
    expect(fetchMock.mock.calls[2]?.[0]).toBe(`/api/conversations/${olderId}`);
    expect((screen.getByLabelText('Câu trả lời của bạn (tiếng Anh)') as HTMLTextAreaElement).value).toBe('Draft for later');
    expect(screen.getByRole('button', { name: /^Buổi 1 ·/ }).getAttribute('aria-current')).toBe('true');
  });

  it('tải thêm buổi cũ vào danh sách và ẩn nút khi hết trang', async () => {
    stubDesktop();
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(response(page([summary, older], 3, cursorId)))
      .mockResolvedValueOnce(response(detail({ turns: [] })))
      .mockResolvedValueOnce(response(page([oldest], 3)));
    vi.stubGlobal('fetch', fetchMock);
    render(<ConversationPanel newSessionTopicId={topicId} />);

    fireEvent.click(await screen.findByRole('button', { name: 'Tải thêm buổi cũ' }));
    expect(await screen.findByRole('button', { name: /^Buổi 1 · 19 thg 10/ })).toBeTruthy();
    expect(fetchMock.mock.calls[2]?.[0]).toBe(`/api/conversations?cursor=${cursorId}`);
    expect(screen.queryByRole('button', { name: 'Tải thêm buổi cũ' })).toBeNull();
  });

  it('hiện gợi ý tăng dần trong cột phải mà không gọi máy chủ', async () => {
    stubDesktop();
    const fetchMock = vi.fn().mockResolvedValueOnce(response(page([summary])))
      .mockResolvedValueOnce(response(detail({ turns: [] })));
    vi.stubGlobal('fetch', fetchMock);
    render(<ConversationPanel newSessionTopicId={topicId} />);
    await screen.findByText('iced latte, oat milk, please, how much');

    fireEvent.click(screen.getByRole('button', { name: 'Xem cấu trúc câu' }));
    expect(screen.getByText('Cấu trúc câu')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Xem câu trả lời mẫu' }));
    expect(screen.getByText('Câu trả lời mẫu')).toBeTruthy();
    expect(screen.getByText('Đã hiện đủ gợi ý.')).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('lưu ghi chú ngay trong cột phải bằng PUT', async () => {
    stubDesktop();
    const saved = { content: 'order a latte', createdAt: '2026-11-09T10:00:00.000Z', updatedAt: '2026-11-09T10:00:00.000Z' };
    const fetchMock = vi.fn().mockResolvedValueOnce(response(page([summary])))
      .mockResolvedValueOnce(response(detail({ turns: [] })))
      .mockResolvedValueOnce(response(saved));
    vi.stubGlobal('fetch', fetchMock);
    render(<ConversationPanel newSessionTopicId={topicId} />);
    await screen.findByRole('heading', { level: 2, name: 'Ghi chú' });

    fireEvent.change(screen.getByLabelText('Nội dung ghi chú'), { target: { value: 'order a latte' } });
    fireEvent.click(screen.getByRole('button', { name: 'Lưu' }));

    expect(await screen.findByText('Đã lưu ghi chú.')).toBeTruthy();
    const [url, init] = fetchMock.mock.calls[2]!;
    expect(url).toBe(`/api/conversations/${id}/note`);
    expect(init.method).toBe('PUT');
    expect(JSON.parse(String(init.body))).toEqual({ content: 'order a latte' });
  });

  it('lỗi đọc chi tiết ngay lần đầu vẫn giữ danh sách buổi vừa tải', async () => {
    stubDesktop();
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(response(page([summary, older])))
      .mockRejectedValueOnce(new TypeError('network')));
    render(<ConversationPanel newSessionTopicId={topicId} />);

    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Buổi 2 ·/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Buổi 1 ·/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Tải lại hội thoại' })).toBeTruthy();
  });

  it('lỗi tải lại giữ danh sách buổi đã tải và cho thử lại', async () => {    stubDesktop();
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(response(page([summary])))
      .mockResolvedValueOnce(response(detail({ turns: [] })))
      .mockRejectedValueOnce(new TypeError('network'));
    vi.stubGlobal('fetch', fetchMock);
    render(<ConversationPanel newSessionTopicId={topicId} />);
    await screen.findByRole('button', { name: /^Buổi 1 ·/ });

    fireEvent.click(screen.getByRole('button', { name: 'Tải lại hội thoại' }));

    await waitFor(() => expect(screen.getByRole('alert')).toBeTruthy());
    expect(screen.getByRole('button', { name: /^Buổi 1 ·/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Tải lại hội thoại' })).toBeTruthy();
  });
});
