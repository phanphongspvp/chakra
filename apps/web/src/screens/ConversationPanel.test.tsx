import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ConversationPanel } from './ConversationPanel';
const id = '00000000-0000-4000-8000-000000000015';
const turnId = '00000000-0000-4000-8000-000000000016';
const topicId = 'ordering-coffee';
const summary = { id, createdAt: '2026-10-21T00:00:00.000Z', topic: topicId, topicTitle: 'Ordering coffee' };
const turn = { turnId, input: 'Hello!', status: 'replied', answer: 'Hello! What do you like?' };
const response = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status });
const page = (items: unknown[], total = items.length) => ({ items, total, nextCursor: null });
const fill = (value = 'Hello!') => fireEvent.change(screen.getByLabelText('Tin nhắn tiếng Anh'), { target: { value } });

describe('hội thoại với AI', () => {
  it('tạo buổi, gửi 3 lượt và giữ đúng thứ tự', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(response(page([]))).mockResolvedValueOnce(response(summary))
      .mockImplementation(async (_url: string, init: RequestInit) => {
        const request = JSON.parse(init.body as string);
        return response({ ...request, status: 'replied', answer: 'Tell me more.' });
      });
    vi.stubGlobal('fetch', fetchMock);
    render(<ConversationPanel newSessionTopicId={topicId} />);
    await screen.findByText('Chọn Buổi mới để bắt đầu.');
    fireEvent.click(screen.getByRole('button', { name: 'Buổi mới' }));
    await screen.findByLabelText('Tin nhắn tiếng Anh');
    for (const input of ['Hello!', 'I like music.', 'I play guitar.']) {
      fill(input);
      fireEvent.click(screen.getByRole('button', { name: 'Gửi tin nhắn' }));
      await waitFor(() => expect((screen.getByLabelText('Tin nhắn tiếng Anh') as HTMLTextAreaElement).value).toBe(''));
    }
    expect(screen.getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      'Bạn: Hello!AI: Tell me more.Dịch',
      'Bạn: I like music.AI: Tell me more.Dịch',
      'Bạn: I play guitar.AI: Tell me more.Dịch',
    ]);
    const requests = fetchMock.mock.calls.slice(2).map(([, init]) => JSON.parse(init.body as string));
    expect(new Set(requests.map((request) => request.turnId)).size).toBe(3);
  });

  it('tải lại mở buổi gần nhất và hiển thị nội dung đã lưu', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(response(page([summary])))
      .mockResolvedValueOnce(response({ ...summary, turns: [turn] })));
    render(<ConversationPanel newSessionTopicId={topicId} />);
    expect(await screen.findByText('Hello! What do you like?')).toBeTruthy();
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
  });

  it('giữ cụm ghi âm và ô nhập chữ trong khối dính đáy, tách khỏi vùng hội thoại cuộn', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(response(page([summary])))
      .mockResolvedValueOnce(response({ ...summary, turns: [turn] })));
    render(<ConversationPanel newSessionTopicId={topicId} />);

    const recorder = await screen.findByRole('group', { name: 'Ghi âm câu trả lời' });
    const composer = screen.getByLabelText('Tin nhắn tiếng Anh');
    const dock = recorder.closest('.practice-dock');
    const body = screen.getByText('Hello! What do you like?').closest('.practice-body');
    expect(dock).not.toBeNull();
    expect(dock?.contains(composer)).toBe(true);
    expect(body).not.toBeNull();
    expect(body?.contains(dock as Node)).toBe(false);
    expect(screen.getByRole('heading', { level: 1 }).closest('.practice-head')).not.toBeNull();
  });

  it('thu gọn bảng nhập còn thanh mic và mở rộng lại được', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(response(page([summary])))
      .mockResolvedValueOnce(response({ ...summary, turns: [turn] })));
    render(<ConversationPanel newSessionTopicId={topicId} />);
    await screen.findByText('Hello! What do you like?');

    const collapse = screen.getByRole('button', { name: 'Thu gọn bảng nhập' });
    expect(collapse.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByLabelText('Tin nhắn tiếng Anh')).toBeTruthy();
    fireEvent.click(collapse);

    expect(screen.queryByLabelText('Tin nhắn tiếng Anh')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Gợi ý' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Nhấn để nói' })).toBeTruthy();
    const expand = screen.getByRole('button', { name: 'Mở rộng bảng nhập' });
    expect(expand.getAttribute('aria-expanded')).toBe('false');
    expect(expand).toBe(document.activeElement);

    fireEvent.click(expand);
    expect(screen.getByLabelText('Tin nhắn tiếng Anh')).toBeTruthy();
    const collapseAgain = screen.getByRole('button', { name: 'Thu gọn bảng nhập' });
    expect(collapseAgain.getAttribute('aria-expanded')).toBe('true');
    expect(collapseAgain).toBe(document.activeElement);
  });

  it('nhớ trạng thái thu gọn bảng nhập trên thiết bị', async () => {
    window.localStorage.setItem('chakra.practice-dock-collapsed', '1');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(response(page([summary])))
      .mockResolvedValueOnce(response({ ...summary, turns: [turn] })));
    render(<ConversationPanel newSessionTopicId={topicId} />);
    await screen.findByText('Hello! What do you like?');

    expect(screen.queryByLabelText('Tin nhắn tiếng Anh')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Mở rộng bảng nhập' }));

    expect(screen.getByLabelText('Tin nhắn tiếng Anh')).toBeTruthy();
    expect(window.localStorage.getItem('chakra.practice-dock-collapsed')).toBe('0');
  });

  it('hiện dòng meta Buổi · ngày · trạng thái và tiêu đề thật của buổi', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(response(page([summary])))
      .mockResolvedValueOnce(response({ ...summary, turns: [] })));
    render(<ConversationPanel newSessionTopicId={topicId} />);

    expect(await screen.findByText('Buổi 1 · 21 thg 10 · Sẵn sàng luyện tập.')).toBeTruthy();
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Ordering coffee');
  });

  it('giới hạn ô nhập ở 1000 ký tự và có bộ đếm', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(response(page([summary])))
      .mockResolvedValueOnce(response({ ...summary, turns: [] })));
    render(<ConversationPanel newSessionTopicId={topicId} />);

    const input = await screen.findByLabelText('Tin nhắn tiếng Anh') as HTMLInputElement;
    expect(input.maxLength).toBe(1000);
    expect(screen.getByText('0 / 1000')).toBeTruthy();
    fill('Hello!');
    expect(screen.getByText('6 / 1000')).toBeTruthy();
  });

  it('chọn buổi khác trong chip thì đọc đúng hội thoại của buổi đó', async () => {
    const older = { id: '00000000-0000-4000-8000-000000000014', createdAt: '2026-10-20T00:00:00.000Z', topic: null, topicTitle: null };
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(response(page([summary, older])))
      .mockResolvedValueOnce(response({ ...summary, turns: [turn] }))
      .mockResolvedValueOnce(response({ ...older, turns: [{ ...turn, input: 'Old message' }] }));
    vi.stubGlobal('fetch', fetchMock);
    render(<ConversationPanel newSessionTopicId={topicId} />);
    await screen.findByText('Hello! What do you like?');

    fill('Draft for later');
    fireEvent.click(screen.getByRole('button', { name: 'Buổi 2' }));
    fireEvent.click(await screen.findByRole('button', { name: /^Buổi 1 ·/ }));

    expect(await screen.findByText('Old message')).toBeTruthy();
    expect(fetchMock.mock.calls[2]?.[0]).toBe(`/api/conversations/${older.id}`);
    expect((screen.getByLabelText('Tin nhắn tiếng Anh') as HTMLInputElement).value).toBe('Draft for later');
  });

  it('mở đúng buổi được chọn từ Lịch sử thay vì buổi gần nhất', async () => {
    const older = { id: '00000000-0000-4000-8000-000000000014', createdAt: '2026-10-20T00:00:00.000Z', topic: null, topicTitle: null };
    const fetchMock = vi.fn().mockResolvedValueOnce(response(page([summary, older])))
      .mockResolvedValueOnce(response({ ...older, turns: [{ ...turn, input: 'Old message' }] }))
      .mockResolvedValueOnce(response(page([summary, older])))
      .mockResolvedValueOnce(response({ ...summary, turns: [{ ...turn, input: 'Latest message' }] }));
    vi.stubGlobal('fetch', fetchMock);
    render(<ConversationPanel initialConversationId={older.id} newSessionTopicId={topicId} />);

    expect(await screen.findByText('Old message')).toBeTruthy();
    expect(fetchMock.mock.calls[1]?.[0]).toBe(`/api/conversations/${older.id}`);

    fireEvent.click(screen.getByRole('button', { name: 'Tải lại hội thoại' }));
    expect(await screen.findByText('Latest message')).toBeTruthy();
    expect(fetchMock.mock.calls[3]?.[0]).toBe(`/api/conversations/${summary.id}`);
  });

  it('mở buổi ngoài trang đầu vẫn hiện đúng số thứ tự trong bộ chọn', async () => {
    const older = { id: '00000000-0000-4000-8000-000000000014', createdAt: '2026-10-20T00:00:00.000Z', topic: null, topicTitle: null };
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce(response(page([summary], 21)))
      .mockResolvedValueOnce(response({ ...older, turns: [{ ...turn, input: 'Old message' }] })));
    render(<ConversationPanel initialConversationId={older.id} initialSessionNumber={5} newSessionTopicId={topicId} />);

    expect(await screen.findByText('Old message')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Buổi 5' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Buổi 5' }));
    expect(await screen.findByRole('button', { name: /^Buổi 5 · 20 thg 10/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /^Buổi 21 · 21 thg 10/ })).toBeTruthy();
  });

  it('lỗi mạng giữ cùng turnId và nội dung khi thử lại, không gửi kép', async () => {
    let finish!: (value: Response) => void;
    const fetchMock = vi.fn().mockResolvedValueOnce(response(page([summary])))
      .mockResolvedValueOnce(response({ ...summary, turns: [] }))
      .mockRejectedValueOnce(new TypeError('network'))
      .mockImplementationOnce((_url: string, init: RequestInit) => new Promise<Response>((resolve) => {
        finish = () => resolve(response({ ...JSON.parse(init.body as string), status: 'replied', answer: 'Recovered.' }));
      }));
    vi.stubGlobal('fetch', fetchMock);
    render(<ConversationPanel newSessionTopicId={topicId} />);
    await screen.findByText(/Sẵn sàng luyện tập/);
    fill();
    fireEvent.click(screen.getByRole('button', { name: 'Gửi tin nhắn' }));
    // Lỗi nằm ngay dưới nội dung vừa gõ; nội dung vẫn còn trong bản chép lời và ô nhập.
    expect((await screen.findByRole('alert')).textContent).toContain('Chưa gửi được lượt này do lỗi kết nối');
    expect(screen.getByText('Hoặc ghi âm lại bằng micro.')).toBeTruthy();
    expect((screen.getByLabelText('Tin nhắn tiếng Anh') as HTMLInputElement).value).toBe('Hello!');
    fireEvent.click(screen.getByRole('button', { name: 'Gửi lại lượt này' }));
    fireEvent.click(screen.getByRole('button', { name: 'Gửi lại lượt này' }));
    expect(fetchMock).toHaveBeenCalledTimes(4);
    expect(fetchMock.mock.calls[2]![1].body).toBe(fetchMock.mock.calls[3]![1].body);
    await act(async () => { finish(new Response()); });
    expect(await screen.findByText('Recovered.')).toBeTruthy();
  });

  it('khôi phục lượt failed sau tải lại bằng đúng ID cũ', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(response(page([summary])))
      .mockResolvedValueOnce(response({ ...summary, turns: [{ ...turn, status: 'failed', answer: null }] }))
      .mockResolvedValueOnce(response(turn));
    vi.stubGlobal('fetch', fetchMock);
    render(<ConversationPanel newSessionTopicId={topicId} />);
    // Lượt failed đã lưu tự mở chế độ gửi lại cùng turnId, không tạo lượt mới.
    const retry = await screen.findByRole('button', { name: 'Gửi lại lượt này' });
    expect(screen.getByRole('alert').textContent).toContain('Chưa gửi được lượt này do lỗi kết nối');
    expect((screen.getByLabelText('Tin nhắn tiếng Anh') as HTMLInputElement).value).toBe('Hello!');
    // Ghi âm lại bằng micro vẫn dùng được trong lúc chờ gửi lại lượt văn bản.
    expect((screen.getByRole('button', { name: 'Nhấn để nói' }) as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(retry);
    expect(await screen.findByText('Hello! What do you like?')).toBeTruthy();
    expect(JSON.parse(fetchMock.mock.calls[2]![1].body)).toEqual({ turnId, input: 'Hello!' });
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
  });

  it('lượt unknown không bắt thử lại cùng ID, giữ nội dung để gửi như tin mới', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(response(page([summary])))
      .mockResolvedValueOnce(response({ ...summary, turns: [] }))
      .mockImplementationOnce(async (_url: string, init: RequestInit) => response({ ...JSON.parse(init.body as string), status: 'unknown', answer: null }));
    vi.stubGlobal('fetch', fetchMock);
    render(<ConversationPanel newSessionTopicId={topicId} />);
    await screen.findByLabelText('Tin nhắn tiếng Anh');
    fill('Maybe charged');
    fireEvent.click(screen.getByRole('button', { name: 'Gửi tin nhắn' }));
    expect((await screen.findByRole('alert')).textContent).toContain('Chưa rõ');
    expect(screen.queryByRole('button', { name: 'Chuẩn bị thử lại' })).toBeNull();
    const box = screen.getByLabelText('Tin nhắn tiếng Anh') as HTMLTextAreaElement;
    expect(box.value).toBe('Maybe charged');
    expect(box.disabled).toBe(false);
    expect(screen.getByRole('button', { name: 'Gửi tin nhắn' })).toBeTruthy();
  });

  it('hết hạn mức (429) hiện thông báo riêng', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(response(page([summary])))
      .mockResolvedValueOnce(response({ ...summary, turns: [] }))
      .mockResolvedValueOnce(response({}, 429)));
    render(<ConversationPanel newSessionTopicId={topicId} />);
    await screen.findByLabelText('Tin nhắn tiếng Anh');
    fill('Hello!');
    fireEvent.click(screen.getByRole('button', { name: 'Gửi tin nhắn' }));
    expect((await screen.findByRole('alert')).textContent).toContain('hết hạn mức');
  });

  it('phiên bị thu hồi khi gửi sẽ xóa nội dung và thông báo đăng nhập lại', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(response(page([summary])))
      .mockResolvedValueOnce(response({ ...summary, turns: [turn] }))
      .mockResolvedValueOnce(response({}, 401)));
    render(<ConversationPanel newSessionTopicId={topicId} />);
    await screen.findByText('Hello! What do you like?');
    fill('Another message');
    fireEvent.click(screen.getByRole('button', { name: 'Gửi tin nhắn' }));
    expect((await screen.findByRole('alert')).textContent).toContain('đăng nhập lại');
    expect(screen.queryByText('Hello! What do you like?')).toBeNull();
  });

  it('phiên bị thu hồi khi tải lại sẽ xóa nội dung và danh sách buổi', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(response(page([summary])))
      .mockResolvedValueOnce(response({ ...summary, turns: [turn] }))
      .mockResolvedValueOnce(response({}, 401)));
    render(<ConversationPanel newSessionTopicId={topicId} />);
    await screen.findByText('Hello! What do you like?');
    fill('Another message');
    fireEvent.click(screen.getByRole('button', { name: 'Tải lại hội thoại' }));
    expect((await screen.findByRole('alert')).textContent).toContain('đăng nhập lại');
    expect(screen.queryByText('Hello! What do you like?')).toBeNull();
    expect(screen.queryByRole('button', { name: /^Buổi \d/ })).toBeNull();
    expect(screen.queryByLabelText('Tin nhắn tiếng Anh')).toBeNull();
  });

  it('lỗi tải ban đầu cho phép tải lại và phục hồi', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValueOnce(new TypeError('network')).mockResolvedValueOnce(response(page([]))));
    render(<ConversationPanel newSessionTopicId={topicId} />);
    await screen.findByRole('alert');
    fireEvent.click(screen.getByRole('button', { name: 'Tải lại hội thoại' }));
    await screen.findByText('Chọn Buổi mới để bắt đầu.');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('không tạo buổi mới khi chưa có chủ đề hôm nay', async () => {
    const fetchMock = vi.fn().mockResolvedValue(response(page([])));
    vi.stubGlobal('fetch', fetchMock);
    render(<ConversationPanel newSessionTopicId={null} />);

    expect(await screen.findByText('Chưa có chủ đề hôm nay nên chưa tạo được buổi mới. Hãy mở Trang chủ và thử lại.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Buổi mới' }).hasAttribute('disabled')).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Buổi mới' }));
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('hiện lần lượt ba mức gợi ý, không gửi lượt hay gọi máy chủ', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(response(page([summary])))
      .mockResolvedValueOnce(response({ ...summary, turns: [] }));
    vi.stubGlobal('fetch', fetchMock);
    render(<ConversationPanel newSessionTopicId={topicId} />);
    await screen.findByText(/Sẵn sàng luyện tập/);

    expect(screen.queryByText('Từ vựng')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Gợi ý' }));
    expect(screen.getByText('Từ vựng')).toBeTruthy();
    expect(screen.getByText('iced latte, oat milk, please, how much')).toBeTruthy();
    expect(screen.queryByText('Cấu trúc câu')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Gợi ý thêm' }));
    expect(screen.getByText('Cấu trúc câu')).toBeTruthy();
    expect(screen.queryByText('Câu trả lời mẫu')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Gợi ý thêm' }));
    expect(screen.getByText('Câu trả lời mẫu')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Gợi ý thêm' })).toBeNull();
    expect(screen.getByText('Đã hiện đủ gợi ý.')).toBeTruthy();

    const hide = screen.getByRole('button', { name: 'Ẩn gợi ý' });
    expect(hide.getAttribute('aria-expanded')).toBe('true');
    fireEvent.click(hide);
    expect(screen.queryByText('Từ vựng')).toBeNull();
    expect(screen.queryByText('Đã hiện đủ gợi ý.')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Gợi ý' }));
    expect(screen.getByText('Đã hiện đủ gợi ý.')).toBeTruthy();
    fireEvent.keyDown(screen.getByRole('button', { name: 'Ẩn gợi ý' }), { key: 'Escape' });
    expect(screen.queryByText('Đã hiện đủ gợi ý.')).toBeNull();

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole('list', { name: 'Nội dung hội thoại' })).toBeNull();
    expect((screen.getByLabelText('Tin nhắn tiếng Anh') as HTMLTextAreaElement).value).toBe('');
  });

  it('ẩn nút gợi ý khi buổi cũ không có chủ đề', async () => {
    const oldSummary = { ...summary, topic: null, topicTitle: null };
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(response(page([oldSummary])))
      .mockResolvedValueOnce(response({ ...oldSummary, turns: [] })));
    render(<ConversationPanel newSessionTopicId={topicId} />);
    await screen.findByText(/Sẵn sàng luyện tập/);
    expect(screen.queryByRole('button', { name: 'Gợi ý' })).toBeNull();
    expect(screen.getByLabelText('Tin nhắn tiếng Anh')).toBeTruthy();
  });

  it('buổi chưa có lượt trả lời thì không kết thúc được mà hiện lời nhắc', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(response(page([summary])))
      .mockResolvedValueOnce(response({ ...summary, turns: [] }));
    vi.stubGlobal('fetch', fetchMock);
    render(<ConversationPanel newSessionTopicId={topicId} />);

    expect(await screen.findByText('Gửi câu trả lời đầu tiên để có thể kết thúc buổi.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Kết thúc buổi' })).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('màn nhận xét buổi rỗng vẫn có Buổi mới và tạo đúng một buổi', async () => {
    const endedAt = '2026-11-08T10:00:00.000Z';
    const empty = { status: 'failed', reason: 'empty', retryable: false, priority: null, explanation: null, example: null };
    const created = {
      id: '00000000-0000-4000-8000-000000000017', createdAt: '2026-11-18T00:00:00.000Z',
      topic: topicId, topicTitle: 'Ordering coffee', endedAt: null, durationMinutes: 5,
    };
    const fetchMock = vi.fn().mockResolvedValueOnce(response(page([summary])))
      .mockResolvedValueOnce(response({ ...summary, endedAt, feedback: empty, turns: [turn] }))
      .mockResolvedValueOnce(response(created));
    vi.stubGlobal('fetch', fetchMock);
    render(<ConversationPanel newSessionTopicId={topicId} />);

    expect(await screen.findByText('Chưa có lượt trả lời nào để góp ý. Hãy tạo buổi mới và luyện thêm.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Xem lại hội thoại' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Ghi chú của buổi' })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Buổi mới' }));
    expect(await screen.findByText(/Buổi 2 ·/)).toBeTruthy();
    expect(screen.getByLabelText('Tin nhắn tiếng Anh')).toBeTruthy();
    const posts = fetchMock.mock.calls.filter(([url, init]) => url === '/api/conversations' && init?.method === 'POST');
    expect(posts).toHaveLength(1);
  });

  it('màn nhận xét chưa rõ kết quả vẫn có Buổi mới, xem lại và ghi chú', async () => {
    const endedAt = '2026-11-08T10:00:00.000Z';
    const unknown = { status: 'unknown', reason: 'timeout', retryable: false, priority: null, explanation: null, example: null };
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(response(page([summary])))
      .mockResolvedValueOnce(response({ ...summary, endedAt, feedback: unknown, turns: [turn] })));
    render(<ConversationPanel newSessionTopicId={topicId} />);

    expect(await screen.findByText('Chưa rõ kết quả')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Buổi mới' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Xem lại hội thoại' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Ghi chú của buổi' })).toBeTruthy();
  });

  it('bấm + khi có lượt và bản nháp hỏi xác nhận: hủy giữ nháp, xác nhận tạo một buổi', async () => {
    const created = {
      id: '00000000-0000-4000-8000-000000000017', createdAt: '2026-11-18T00:00:00.000Z',
      topic: topicId, topicTitle: 'Ordering coffee', endedAt: null, durationMinutes: 5,
    };
    const fetchMock = vi.fn().mockResolvedValueOnce(response(page([summary])))
      .mockResolvedValueOnce(response({ ...summary, turns: [turn] }))
      .mockResolvedValueOnce(response(created));
    vi.stubGlobal('fetch', fetchMock);
    render(<ConversationPanel newSessionTopicId={topicId} />);
    await screen.findByText('Hello! What do you like?');
    fill('Draft for later');

    fireEvent.click(screen.getByRole('button', { name: 'Buổi mới' }));
    expect(screen.getByRole('dialog', { name: 'Tạo buổi mới?' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Hủy' }));

    expect(screen.queryByRole('dialog')).toBeNull();
    expect((screen.getByLabelText('Tin nhắn tiếng Anh') as HTMLTextAreaElement).value).toBe('Draft for later');
    expect(fetchMock).toHaveBeenCalledTimes(2);

    fireEvent.click(screen.getByRole('button', { name: 'Buổi mới' }));
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận tạo buổi' }));

    expect(await screen.findByText(/Buổi 2 ·/)).toBeTruthy();
    const posts = fetchMock.mock.calls.filter(([url, init]) => url === '/api/conversations' && init?.method === 'POST');
    expect(posts).toHaveLength(1);
    // Buổi cũ vẫn mở trong danh sách buổi để quay lại.
    fireEvent.click(screen.getByRole('button', { name: 'Buổi 2' }));
    expect(await screen.findByRole('button', { name: /^Buổi 1 ·/ })).toBeTruthy();
  });

  it('bấm + khi chỉ có bản nháp cũng hỏi xác nhận và hủy không gọi máy chủ', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(response(page([summary])))
      .mockResolvedValueOnce(response({ ...summary, turns: [] }));
    vi.stubGlobal('fetch', fetchMock);
    render(<ConversationPanel newSessionTopicId={topicId} />);
    await screen.findByLabelText('Tin nhắn tiếng Anh');
    fill('Draft only');

    fireEvent.click(screen.getByRole('button', { name: 'Buổi mới' }));
    expect(screen.getByRole('dialog', { name: 'Tạo buổi mới?' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Hủy' }));

    expect((screen.getByLabelText('Tin nhắn tiếng Anh') as HTMLTextAreaElement).value).toBe('Draft only');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('bấm + liên tiếp sau khi tạo xong chỉ tạo một buổi mới', async () => {
    const created = {
      id: '00000000-0000-4000-8000-000000000017', createdAt: '2026-11-18T00:00:00.000Z',
      topic: topicId, topicTitle: 'Ordering coffee', endedAt: null, durationMinutes: 5,
    };
    const fetchMock = vi.fn().mockResolvedValueOnce(response(page([summary])))
      .mockResolvedValueOnce(response({ ...summary, turns: [] }))
      .mockResolvedValueOnce(response(created));
    vi.stubGlobal('fetch', fetchMock);
    render(<ConversationPanel newSessionTopicId={topicId} />);
    await screen.findByLabelText('Tin nhắn tiếng Anh');

    fireEvent.click(screen.getByRole('button', { name: 'Buổi mới' }));
    await screen.findByText(/Buổi 2 ·/);
    const create = screen.getByRole('button', { name: 'Buổi mới' });
    expect(create.hasAttribute('disabled')).toBe(true);
    fireEvent.click(create);
    fireEvent.click(create);

    await waitFor(() => expect(screen.getByText(/Buổi 2 ·/)).toBeTruthy());
    const posts = fetchMock.mock.calls.filter(([url, init]) => url === '/api/conversations' && init?.method === 'POST');
    expect(posts).toHaveLength(1);
  });

  it('buổi cũ đã kết thúc rỗng vẫn kiểm tra lại được nhận xét chưa rõ', async () => {
    const endedAt = '2026-11-08T10:00:00.000Z';
    const unknown = { status: 'unknown', reason: 'timeout', retryable: false, priority: null, explanation: null, example: null };
    const fetchMock = vi.fn().mockResolvedValueOnce(response(page([summary])))
      .mockResolvedValueOnce(response({ ...summary, endedAt, feedback: unknown, turns: [] }))
      .mockResolvedValueOnce(response({ id, endedAt, feedback: unknown }));
    vi.stubGlobal('fetch', fetchMock);
    render(<ConversationPanel newSessionTopicId={topicId} />);

    fireEvent.click(await screen.findByRole('button', { name: 'Tải lại để kiểm tra' }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3));
    expect(fetchMock.mock.calls[2]![0]).toBe(`/api/conversations/${id}/end`);
  });

  it('kết thúc buổi sau xác nhận, mở màn nhận xét riêng với đủ nội dung', async () => {
    const endedAt = '2026-11-08T10:00:00.000Z';
    const feedback = {
      status: 'done', reason: null, retryable: false,
      priority: 'Dùng thì quá khứ', explanation: 'Hành động đã xong cần thì quá khứ.',
      example: 'I went home.',
    };
    const fetchMock = vi.fn().mockResolvedValueOnce(response(page([summary])))
      .mockResolvedValueOnce(response({ ...summary, turns: [turn] }))
      .mockResolvedValueOnce(response({ id, endedAt, feedback }));
    vi.stubGlobal('fetch', fetchMock);
    render(<ConversationPanel newSessionTopicId={topicId} />);
    await screen.findByText('Hello! What do you like?');

    fireEvent.click(screen.getByRole('button', { name: 'Kết thúc buổi' }));
    expect(screen.getByText(/Bạn có chắc muốn kết thúc buổi/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận kết thúc' }));

    expect(await screen.findByText('Nhận xét đã sẵn sàng')).toBeTruthy();
    const feedbackTitle = screen.getByRole('heading', { name: 'Nhận xét buổi nói' });
    // Hộp xác nhận vừa đóng: focus chuyển về tiêu đề của chế độ xem mới.
    expect(document.activeElement).toBe(feedbackTitle);
    expect(screen.getByText(/· Đã kết thúc$/)).toBeTruthy();
    expect(screen.getByText('Điều nên luyện trước')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Dùng thì quá khứ' })).toBeTruthy();
    expect(screen.getByText('Hành động đã xong cần thì quá khứ.')).toBeTruthy();
    expect(screen.getByText('Câu đúng để thử lại')).toBeTruthy();
    expect(screen.getByText('I went home.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Xem lại hội thoại' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Ghi chú của buổi' })).toBeTruthy();
    // Màn nhận xét là chế độ xem riêng: bản chép lời và ô nhập không hiện cùng lúc.
    expect(screen.queryByText('Hello! What do you like?')).toBeNull();
    expect(screen.queryByLabelText('Tin nhắn tiếng Anh')).toBeNull();
    expect(fetchMock.mock.calls[2]![0]).toBe(`/api/conversations/${id}/end`);
    expect(fetchMock.mock.calls[2]![1].body).toBe('{}');

    fireEvent.click(screen.getByRole('button', { name: 'Xem lại hội thoại' }));
    expect(screen.getByText('Hello! What do you like?')).toBeTruthy();
    const back = screen.getByRole('button', { name: 'Xem nhận xét' });
    expect(document.activeElement).toBe(back);
    fireEvent.click(back);
    expect(screen.getByText('Nhận xét đã sẵn sàng')).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Nhận xét buổi nói' }));
  });

  it('chúc mừng mốc đầu tiên sau khi kết thúc buổi và đóng được', async () => {
    const endedAt = '2026-11-08T10:00:00.000Z';
    const feedback = {
      status: 'done', reason: null, retryable: false,
      priority: 'Nói rõ hơn', explanation: 'Giải thích.', example: 'Please.',
    };
    const fetchMock = vi.fn().mockResolvedValueOnce(response(page([summary])))
      .mockResolvedValueOnce(response({ ...summary, turns: [turn] }))
      .mockResolvedValueOnce(response({ id, endedAt, feedback }))
      .mockResolvedValueOnce(response({
        endedSessions: 1, totalTurns: 1, practiceDays: 1, lastPracticedAt: endedAt,
      }));
    vi.stubGlobal('fetch', fetchMock);
    render(<ConversationPanel userId="learner-a" newSessionTopicId={topicId} />);
    await screen.findByText('Hello! What do you like?');

    fireEvent.click(screen.getByRole('button', { name: 'Kết thúc buổi' }));
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận kết thúc' }));

    expect(await screen.findByText('Bạn vừa đạt mốc: Buổi đầu tiên')).toBeTruthy();
    expect(fetchMock.mock.calls[3]![0]).toBe('/api/progress');

    fireEvent.click(screen.getByRole('button', { name: 'Đóng lời chúc mừng' }));
    expect(screen.queryByText(/Bạn vừa đạt mốc/)).toBeNull();
    expect(window.localStorage.getItem('chakra.milestonesSeen.learner-a')).toContain('first-session');
  });

  it('mở lại buổi đã kết thúc thì không hiện lời chúc mốc', async () => {
    const endedAt = '2026-11-08T10:00:00.000Z';
    const feedback = {
      status: 'done', reason: null, retryable: false,
      priority: 'Nói rõ hơn', explanation: 'Giải thích.', example: 'Please.',
    };
    const fetchMock = vi.fn().mockResolvedValueOnce(response(page([summary])))
      .mockResolvedValueOnce(response({ ...summary, endedAt, feedback, turns: [turn] }));
    vi.stubGlobal('fetch', fetchMock);
    render(<ConversationPanel userId="learner-a" newSessionTopicId={topicId} />);

    expect(await screen.findByText('Nhận xét đã sẵn sàng')).toBeTruthy();
    expect(screen.queryByText(/Bạn vừa đạt mốc/)).toBeNull();
    expect(fetchMock.mock.calls.some(([url]) => url === '/api/progress')).toBe(false);
  });

  it('mở ghi chú của buổi từ màn nhận xét', async () => {
    const endedAt = '2026-11-08T10:00:00.000Z';
    const feedback = {
      status: 'done', reason: null, retryable: false,
      priority: 'Nói rõ hơn', explanation: 'Giải thích.', example: 'Please.',
    };
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(response(page([summary])))
      .mockResolvedValueOnce(response({ ...summary, endedAt, feedback, turns: [turn], note: { content: 'Old note', createdAt: endedAt, updatedAt: endedAt } })));
    render(<ConversationPanel newSessionTopicId={topicId} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Ghi chú của buổi' }));
    expect(screen.getByText('Ghi chú của buổi này')).toBeTruthy();
    expect(screen.getByText('Old note')).toBeTruthy();
  });

  it('hủy xác nhận kết thúc thì không gọi máy chủ', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(response(page([summary])))
      .mockResolvedValueOnce(response({ ...summary, turns: [turn] }));
    vi.stubGlobal('fetch', fetchMock);
    render(<ConversationPanel newSessionTopicId={topicId} />);
    await screen.findByText('Hello! What do you like?');
    fireEvent.click(screen.getByRole('button', { name: 'Kết thúc buổi' }));
    fireEvent.click(screen.getByRole('button', { name: 'Hủy' }));
    expect(screen.queryByText(/Bạn có chắc muốn kết thúc buổi/)).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('góp ý lỗi an toàn có nút thử lại và cập nhật khi thành công', async () => {
    const endedAt = '2026-11-08T10:00:00.000Z';
    const failed = { status: 'failed', reason: 'provider', retryable: true, priority: null, explanation: null, example: null };
    const done = { ...failed, status: 'done', reason: null, retryable: false, priority: 'Sửa thì', explanation: 'Giải thích.', example: 'Fixed sentence.' };
    const fetchMock = vi.fn().mockResolvedValueOnce(response(page([summary])))
      .mockResolvedValueOnce(response({ ...summary, turns: [turn] }))
      .mockResolvedValueOnce(response({ id, endedAt, feedback: failed }))
      .mockResolvedValueOnce(response({ id, endedAt, feedback: done }));
    vi.stubGlobal('fetch', fetchMock);
    render(<ConversationPanel newSessionTopicId={topicId} />);
    await screen.findByText('Hello! What do you like?');
    fireEvent.click(screen.getByRole('button', { name: 'Kết thúc buổi' }));
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận kết thúc' }));
    expect(await screen.findByText('Chưa tạo được nhận xét')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
    expect(await screen.findByText('Nhận xét đã sẵn sàng')).toBeTruthy();
    expect(screen.getByText('Sửa thì')).toBeTruthy();
    expect(screen.getByText('Fixed sentence.')).toBeTruthy();
    expect(fetchMock.mock.calls[3]![0]).toBe(`/api/conversations/${id}/feedback/retry`);
  });

  it('góp ý failed không retryable thì không có nút thử lại', async () => {
    const endedAt = '2026-11-08T10:00:00.000Z';
    const empty = { status: 'failed', reason: 'empty', retryable: false, priority: null, explanation: null, example: null };
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(response(page([summary])))
      .mockResolvedValueOnce(response({ ...summary, turns: [turn] }))
      .mockResolvedValueOnce(response({ id, endedAt, feedback: empty })));
    render(<ConversationPanel newSessionTopicId={topicId} />);
    await screen.findByText('Hello! What do you like?');
    fireEvent.click(screen.getByRole('button', { name: 'Kết thúc buổi' }));
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận kết thúc' }));
    expect(await screen.findByText('Chưa tạo được nhận xét')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Thử lại' })).toBeNull();
  });

  it('góp ý unknown chỉ cho tải lại kiểm tra, không tự thử lại', async () => {
    const endedAt = '2026-11-08T10:00:00.000Z';
    const unknown = { status: 'unknown', reason: 'timeout', retryable: false, priority: null, explanation: null, example: null };
    const fetchMock = vi.fn().mockResolvedValueOnce(response(page([summary])))
      .mockResolvedValueOnce(response({ ...summary, turns: [turn] }))
      .mockResolvedValueOnce(response({ id, endedAt, feedback: unknown }))
      .mockResolvedValueOnce(response({ id, endedAt, feedback: unknown }));
    vi.stubGlobal('fetch', fetchMock);
    render(<ConversationPanel newSessionTopicId={topicId} />);
    await screen.findByText('Hello! What do you like?');
    fireEvent.click(screen.getByRole('button', { name: 'Kết thúc buổi' }));
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận kết thúc' }));
    expect(await screen.findByText('Chưa rõ kết quả')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Thử lại' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Tải lại để kiểm tra' }));
    // Kiểm tra lại chỉ gọi end idempotent, không gọi endpoint retry gây phí hai lần.
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(4));
    expect(fetchMock.mock.calls[3]![0]).toBe(`/api/conversations/${id}/end`);
    expect(fetchMock.mock.calls.some(([url]) => String(url).includes('/feedback/retry'))).toBe(false);
  });

  it('mở lại buổi đã kết thúc thì hiện nhận xét đã lưu và chỉ để xem', async () => {
    const endedAt = '2026-11-08T10:00:00.000Z';
    const feedback = { status: 'done', reason: null, retryable: false, priority: 'Góp ý đã lưu', explanation: 'Giải thích.', example: 'Example.' };
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(response(page([summary])))
      .mockResolvedValueOnce(response({ ...summary, endedAt, feedback, turns: [turn] })));
    render(<ConversationPanel newSessionTopicId={topicId} />);
    expect(await screen.findByText('Góp ý đã lưu')).toBeTruthy();
    expect(screen.getByText(/· Đã kết thúc$/)).toBeTruthy();
    expect(screen.queryByLabelText('Tin nhắn tiếng Anh')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Xem lại hội thoại' }));
    expect(screen.getByText('Hello! What do you like?')).toBeTruthy();
  });

  it('buổi đã kết thúc chỉ để đọc, không hiện nút chuẩn bị gửi lại', async () => {
    const endedAt = '2026-11-08T10:00:00.000Z';
    const feedback = { status: 'done', reason: null, retryable: false, priority: 'Ưu tiên', explanation: 'Giải thích.', example: 'Example.' };
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(response(page([summary])))
      .mockResolvedValueOnce(response({ ...summary, endedAt, feedback, turns: [{ ...turn, status: 'transcribed', answer: null }] })));
    render(<ConversationPanel newSessionTopicId={topicId} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Xem lại hội thoại' }));
    expect(screen.getByText('Đã chép lời, chưa có câu trả lời.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Chuẩn bị thử lại' })).toBeNull();
    expect(screen.queryByLabelText('Tin nhắn tiếng Anh')).toBeNull();
  });

  it('lỗi mạng khi kết thúc vẫn giữ bản chép lời và cho thử lại', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(response(page([summary])))
      .mockResolvedValueOnce(response({ ...summary, turns: [turn] }))
      .mockRejectedValueOnce(new TypeError('network'));
    vi.stubGlobal('fetch', fetchMock);
    render(<ConversationPanel newSessionTopicId={topicId} />);
    await screen.findByText('Hello! What do you like?');
    fireEvent.click(screen.getByRole('button', { name: 'Kết thúc buổi' }));
    fireEvent.click(screen.getByRole('button', { name: 'Xác nhận kết thúc' }));
    expect(await screen.findByText(/Không xác nhận được việc kết thúc/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Thử lại' })).toBeTruthy();
    expect(screen.queryByLabelText('Tin nhắn tiếng Anh')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Xem lại hội thoại' }));
    expect(screen.getByText('Hello! What do you like?')).toBeTruthy();
  });

  it('góp ý pending sau reload hiện trạng thái đang tạo, không gọi lại máy chủ', async () => {
    const endedAt = '2026-11-08T10:00:00.000Z';
    const pending = { status: 'pending', reason: null, retryable: false, priority: null, explanation: null, example: null };
    const fetchMock = vi.fn().mockResolvedValueOnce(response(page([summary])))
      .mockResolvedValueOnce(response({ ...summary, endedAt, feedback: pending, turns: [turn] }));
    vi.stubGlobal('fetch', fetchMock);
    render(<ConversationPanel newSessionTopicId={topicId} />);
    expect(await screen.findByText('Đang tạo nhận xét…')).toBeTruthy();
    expect(screen.getByText(/Thường mất vài chục giây/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Tải lại để kiểm tra' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Thử lại' })).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('khóa tạo buổi, đổi buổi, tải lại và kết thúc khi đang gửi lượt', async () => {
    let finish!: (value: Response) => void;
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(response(page([summary])))
      .mockResolvedValueOnce(response({ ...summary, turns: [turn] }))
      .mockImplementationOnce(() => new Promise<Response>((resolve) => { finish = resolve; }));
    vi.stubGlobal('fetch', fetchMock);
    render(<ConversationPanel newSessionTopicId={topicId} />);
    await screen.findByLabelText('Tin nhắn tiếng Anh');

    fill('Hello again');
    fireEvent.click(screen.getByRole('button', { name: 'Gửi tin nhắn' }));

    await waitFor(() => expect((screen.getByRole('button', { name: 'Buổi mới' }) as HTMLButtonElement).disabled).toBe(true));
    expect((screen.getByRole('button', { name: 'Buổi 1' }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole('button', { name: 'Tải lại hội thoại' }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole('button', { name: 'Kết thúc buổi' }) as HTMLButtonElement).disabled).toBe(true);

    finish(response({ ...turn, turnId: '00000000-0000-4000-8000-000000000099', input: 'Hello again', status: 'replied', answer: 'Sure.' }));
    expect(await screen.findByText('Sure.')).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Buổi mới' }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('unmount hủy request và không hiển thị phản hồi muộn', async () => {
    let signal: AbortSignal | undefined;
    vi.stubGlobal('fetch', vi.fn((_url: string, init: RequestInit) => {
      signal = init.signal!;
      return new Promise<Response>(() => {});
    }));
    const { unmount } = render(<ConversationPanel newSessionTopicId={topicId} />);
    unmount();
    expect(signal?.aborted).toBe(true);
  });
});
