import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';

const conversationId = '00000000-0000-4000-8000-000000000015';
const createdConversationId = '00000000-0000-4000-8000-000000000017';
const todayTopicId = 'ordering-coffee';
const profile = {
  user: { id: '00000000-0000-4000-8000-000000000010', username: 'learner_a', createdAt: '2026-10-19T00:00:00.000Z' },
  expiresAt: new Date(Date.now() + 3600000).toISOString(),
};
const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status });

type ConversationFixture = { id: string; createdAt: string; topic: string | null; topicTitle: string | null };

function stubApi(options: {
  me?: boolean;
  topics?: boolean;
  conversations?: ConversationFixture[];
  detail?: unknown;
  progress?: unknown;
} = {}) {
  const conversations = options.conversations ?? [];
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url === '/api/auth/me') return options.me === false ? new Response(null, { status: 401 }) : json(profile);
    if (url === '/api/auth/login') return json(profile);
    if (url === '/api/auth/logout') return new Response(null, { status: 204 });
    if (url === '/api/topics/today') {
      return options.topics === false ? new Response(null, { status: 503 }) : json({ date: '2026-11-04', topicId: todayTopicId });
    }
    if (url === '/api/conversations' || url.startsWith('/api/conversations?')) {
      if (init?.method === 'POST') {
        const body = JSON.parse(String(init.body));
        return json({ id: createdConversationId, createdAt: '2026-11-04T00:00:00.000Z', topic: body.topicId, topicTitle: 'Travel plans', durationMinutes: body.durationMinutes ?? 5 }, 201);
      }
      return json({ items: conversations, total: conversations.length, nextCursor: null });
    }
    if (url.startsWith('/api/conversations/')) {
      return json(options.detail ?? { id: conversationId, createdAt: '2026-10-21T00:00:00.000Z', topic: todayTopicId, topicTitle: 'Ordering coffee', turns: [] });
    }
    if (url === '/api/health') return json({ status: 'ok' });
    if (url === '/api/progress') return json(options.progress ?? { endedSessions: 0, totalTurns: 0, practiceDays: 0, lastPracticedAt: null });
    throw new Error(`Unexpected request: ${url}`);
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function atPath(path: string) {
  window.history.replaceState(null, '', path);
}

function stubDesktop() {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: true,
    media: query,
    onchange: null,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    addListener: vi.fn(),
    removeListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }));
}

describe('khung ứng dụng', () => {
  it('kiểm tra phiên rồi mở Trang chủ với điều hướng bốn mục', async () => {
    stubApi();
    render(<App />);

    expect(screen.getByRole('status').textContent).toBe('Đang kiểm tra phiên…');
    expect(await screen.findByText('Chào learner_a')).toBeTruthy();

    expect(screen.getByRole('banner').textContent).toContain('Trang chủ');
    const nav = screen.getByRole('navigation', { name: 'Điều hướng chính' });
    for (const name of ['Trang chủ', 'Luyện nói', 'Lịch sử', 'Hồ sơ']) {
      expect(within(nav).getByRole('button', { name })).toBeTruthy();
    }
    expect(within(nav).getByRole('button', { name: 'Trang chủ' }).getAttribute('aria-current')).toBe('page');
  });

  it('mở trực tiếp đường dẫn sau đăng nhập hiển thị đúng màn hình', async () => {
    atPath('/history');
    stubApi();
    render(<App />);

    expect(await screen.findByText('Lịch sử luyện nói')).toBeTruthy();
    expect(window.location.pathname).toBe('/history');
    expect(screen.getByRole('button', { name: 'Lịch sử' }).getAttribute('aria-current')).toBe('page');
  });

  it('URL có dấu / ở cuối được chuẩn hoá về đường dẫn của màn hình', async () => {
    atPath('/history/');
    stubApi();
    render(<App />);

    expect(await screen.findByText('Lịch sử luyện nói')).toBeTruthy();
    expect(window.location.pathname).toBe('/history');
  });

  it('URL lạ quay về Trang chủ và thay URL đã mở', async () => {
    atPath('/khong-ton-tai');
    stubApi();
    render(<App />);

    expect(await screen.findByText('Chào learner_a')).toBeTruthy();
    expect(window.location.pathname).toBe('/');
  });

  it('bấm tab đổi URL và back/forward đổi màn hình theo lịch sử', async () => {
    stubApi();
    render(<App />);
    await screen.findByText('Chào learner_a');

    fireEvent.click(screen.getByRole('button', { name: 'Hồ sơ' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'learner_a' })).toBeTruthy();
    expect(window.location.pathname).toBe('/profile');

    // jsdom không chạy back/forward thật; mô phỏng đúng thứ tự trình duyệt: đổi URL rồi phát popstate.
    act(() => {
      window.history.replaceState(null, '', '/history');
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    expect(await screen.findByText('Lịch sử luyện nói')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Lịch sử' }).getAttribute('aria-current')).toBe('page');

    act(() => {
      window.history.replaceState(null, '', '/profile');
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    expect(await screen.findByRole('heading', { level: 1, name: 'learner_a' })).toBeTruthy();
    expect(window.location.pathname).toBe('/profile');
  });

  it('ở desktop hiển thị rail trái thay cho header và tab bar', async () => {
    stubDesktop();
    stubApi();
    const { container } = render(<App />);
    await screen.findByText('Chào learner_a');

    const nav = screen.getByRole('navigation', { name: 'Điều hướng chính' });
    const rail = nav.closest('aside');
    expect(rail?.className).toContain('app-rail');
    expect(screen.queryByRole('banner')).toBeNull();
    expect(container.querySelector('.app-nav')).toBeNull();
    for (const name of ['Trang chủ', 'Luyện nói', 'Lịch sử', 'Hồ sơ']) {
      expect(within(nav).getByRole('button', { name })).toBeTruthy();
    }
    expect(within(rail as HTMLElement).getByRole('img', { name: 'Tài khoản learner_a' })).toBeTruthy();
    expect(within(rail as HTMLElement).getByRole('button', { name: 'Chuyển sang tiếng Anh - en' })).toBeTruthy();
  });

  it('chuyển giữa Lịch sử, Luyện nói và Hồ sơ mà không mất phiên', async () => {
    stubApi();
    render(<App />);
    await screen.findByText('Chào learner_a');

    fireEvent.click(screen.getByRole('button', { name: 'Lịch sử' }));
    expect(await screen.findByText('Lịch sử luyện nói')).toBeTruthy();
    expect(await screen.findByText('Chưa có buổi luyện nào')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Luyện nói' }));
    expect(await screen.findByText('Luyện hội thoại')).toBeTruthy();
    expect(await screen.findByText('Chọn Buổi mới để bắt đầu.')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Hồ sơ' }));
    expect(await screen.findByRole('heading', { level: 1, name: 'learner_a' })).toBeTruthy();
    expect(screen.getByText('learner_a')).toBeTruthy();
    expect(await screen.findByText('Đã kết nối')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Kiểm tra lại' })).toBeTruthy();
  });

  it('chuyển focus tới nội dung chính khi đổi trang qua BottomNav', async () => {
    stubApi();
    render(<App />);
    await screen.findByText('Chào learner_a');
    const main = screen.getByRole('main');
    // Tải trang lần đầu không được cướp focus.
    expect(document.activeElement).toBe(document.body);

    const historyButton = screen.getByRole('button', { name: 'Lịch sử' });
    act(() => historyButton.focus());
    fireEvent.click(historyButton);
    await screen.findByText('Lịch sử luyện nói');

    await waitFor(() => expect(document.activeElement).toBe(main));

    // Bấm lại mục đang mở thì giữ nguyên focus hiện tại.
    const activeMain = document.activeElement;
    fireEvent.click(screen.getByRole('button', { name: 'Lịch sử' }));
    expect(document.activeElement).toBe(activeMain);
  });

  it('chuyển focus tới nội dung chính khi mở buổi từ Lịch sử', async () => {
    stubApi({
      conversations: [{ id: conversationId, createdAt: '2026-10-21T00:00:00.000Z', topic: todayTopicId, topicTitle: 'Ordering coffee' }],
      detail: {
        id: conversationId,
        createdAt: '2026-10-21T00:00:00.000Z',
        topic: todayTopicId,
        topicTitle: 'Ordering coffee',
        turns: [{
          turnId: '00000000-0000-4000-8000-000000000016',
          input: 'Hello!',
          status: 'replied',
          answer: 'Hello! What do you like?',
        }],
      },
    });
    render(<App />);
    await screen.findByText('Chào learner_a');

    fireEvent.click(screen.getByRole('button', { name: 'Lịch sử' }));
    const openButton = await screen.findByRole('button', { name: 'Mở buổi 1' });
    act(() => openButton.focus());
    fireEvent.click(openButton);
    await screen.findByText('Hello! What do you like?');

    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('main')));
  });

  it('giữ nguyên màn hình đang mở khi kiểm tra lại phiên', async () => {
    const fetchMock = stubApi();
    render(<App />);
    await screen.findByText('Chào learner_a');
    fireEvent.click(screen.getByRole('button', { name: 'Hồ sơ' }));
    await screen.findByRole('heading', { level: 1, name: 'learner_a' });

    fireEvent.focus(window);

    expect(await screen.findByRole('heading', { level: 1, name: 'learner_a' })).toBeTruthy();
    await waitFor(() => expect(
      fetchMock.mock.calls.filter(([url]) => url === '/api/auth/me').length,
    ).toBe(2));
  });

  it('không chớp màn hình tải và không unmount màn hình khi kiểm tra lại phiên', async () => {
    let resolveRefresh!: (value: Response) => void;
    const fetchMock = vi.fn((input: RequestInfo | URL) => {
      const url = String(input);
      if (url === '/api/auth/me') {
        const meCalls = fetchMock.mock.calls.filter(([item]) => String(item) === '/api/auth/me').length;
        return meCalls === 1
          ? Promise.resolve(json(profile))
          : new Promise<Response>((resolve) => { resolveRefresh = resolve; });
      }
      if (url === '/api/health') return Promise.resolve(json({ status: 'ok' }));
      if (url === '/api/progress') return Promise.resolve(json({ endedSessions: 0, totalTurns: 0, practiceDays: 0, lastPracticedAt: null }));
      if (url === '/api/conversations' || url.startsWith('/api/conversations?')) {
        return Promise.resolve(json({ items: [], total: 0, nextCursor: null }));
      }
      return Promise.resolve(json([]));
    });
    vi.stubGlobal('fetch', fetchMock);
    render(<App />);
    await screen.findByText('Chào learner_a');
    fireEvent.click(screen.getByRole('button', { name: 'Hồ sơ' }));
    await screen.findByRole('heading', { level: 1, name: 'learner_a' });

    fireEvent.focus(window);

    // Trong lúc máy chủ chưa trả lời, app shell phải còn nguyên thay vì bị thay bằng màn hình tải.
    expect(screen.getByRole('heading', { level: 1, name: 'learner_a' })).toBeTruthy();
    expect(screen.queryByText('Đang kiểm tra phiên…')).toBeNull();

    await act(async () => { resolveRefresh(json(profile)); });
    await waitFor(() => expect(
      fetchMock.mock.calls.filter(([url]) => url === '/api/auth/me').length,
    ).toBe(2));
  });

  it('giữ URL mở trực tiếp khi chưa đăng nhập rồi vào đúng màn hình sau đăng nhập', async () => {
    atPath('/profile');
    stubApi({ me: false });
    render(<App />);
    expect(await screen.findByText('Luyện nói tiếng Anh, từng chút một.')).toBeTruthy();
    expect(window.location.pathname).toBe('/profile');

    fireEvent.change(screen.getByLabelText('Email hoặc tên tài khoản'), { target: { value: 'learner_a' } });
    fireEvent.change(screen.getByLabelText('Mật khẩu'), { target: { value: 'fake-testing-password-only-123' } });
    fireEvent.click(screen.getByRole('button', { name: 'Đăng nhập' }));

    expect(await screen.findByRole('heading', { level: 1, name: 'learner_a' })).toBeTruthy();
    expect(window.location.pathname).toBe('/profile');
  });

  it('đăng xuất trở về màn hình đăng nhập và xóa điều hướng', async () => {
    const fetchMock = stubApi();
    render(<App />);
    await screen.findByText('Chào learner_a');

    fireEvent.click(screen.getByRole('button', { name: 'Hồ sơ' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Đăng xuất' }));

    expect(await screen.findByText('Luyện nói tiếng Anh, từng chút một.')).toBeTruthy();
    expect(screen.queryByRole('navigation', { name: 'Điều hướng chính' })).toBeNull();
    expect(window.location.pathname).toBe('/');
    await waitFor(() => expect(fetchMock.mock.calls.some(([url]) => url === '/api/auth/logout')).toBe(true));
  });

  it('đăng nhập thành công từ màn hình đăng nhập', async () => {
    stubApi({ me: false });
    render(<App />);
    expect(await screen.findByText('Luyện nói tiếng Anh, từng chút một.')).toBeTruthy();

    fireEvent.change(screen.getByLabelText('Email hoặc tên tài khoản'), { target: { value: 'learner_a' } });
    fireEvent.change(screen.getByLabelText('Mật khẩu'), { target: { value: 'fake-testing-password-only-123' } });
    fireEvent.click(screen.getByRole('button', { name: 'Đăng nhập' }));

    expect(await screen.findByText('Chào learner_a')).toBeTruthy();
  });

  it('mở đúng buổi cũ từ Lịch sử sang màn hình Luyện nói', async () => {
    stubApi({
      conversations: [{ id: conversationId, createdAt: '2026-10-21T00:00:00.000Z', topic: todayTopicId, topicTitle: 'Ordering coffee' }],
      detail: {
        id: conversationId,
        createdAt: '2026-10-21T00:00:00.000Z',
        topic: todayTopicId,
        topicTitle: 'Ordering coffee',
        turns: [{
          turnId: '00000000-0000-4000-8000-000000000016',
          input: 'Hello!',
          status: 'replied',
          answer: 'Hello! What do you like?',
        }],
      },
    });
    render(<App />);
    await screen.findByText('Chào learner_a');

    fireEvent.click(screen.getByRole('button', { name: 'Lịch sử' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Mở buổi 1' }));

    expect(await screen.findByText('Hello! What do you like?')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Luyện nói' }).getAttribute('aria-current')).toBe('page');
  });

  it('chặn tạo buổi mới khi chưa tải được chủ đề hôm nay', async () => {
    stubApi({ topics: false });
    render(<App />);
    await screen.findByText('Chào learner_a');

    fireEvent.click(screen.getByRole('button', { name: 'Luyện nói' }));
    const start = await screen.findByRole('button', { name: 'Buổi mới' });
    await waitFor(() => expect(start.hasAttribute('disabled')).toBe(true));
    expect(screen.getByText(/Chưa có chủ đề hôm nay/)).toBeTruthy();
  });

  it('bắt đầu buổi từ Trang chủ với chủ đề đang chọn', async () => {
    const fetchMock = stubApi();
    render(<App />);
    expect(await screen.findByText('Ordering coffee')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Đổi chủ đề' }));
    expect(await screen.findByText('Travel plans')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Bắt đầu buổi nói' }));
    expect(await screen.findByText('Luyện hội thoại')).toBeTruthy();

    const post = fetchMock.mock.calls.find(([url, init]) =>
      String(url) === '/api/conversations' && (init as RequestInit | undefined)?.method === 'POST');
    expect(JSON.parse(String((post?.[1] as RequestInit).body))).toEqual({ topicId: 'travel-plans', durationMinutes: 5 });
  });

  it('chọn 15 phút rồi bắt đầu thì tạo buổi với thời lượng đã chọn', async () => {
    const fetchMock = stubApi();
    render(<App />);
    expect(await screen.findByText('Ordering coffee')).toBeTruthy();

    fireEvent.click(screen.getByRole('radio', { name: '15 phút' }));
    fireEvent.click(screen.getByRole('button', { name: 'Bắt đầu buổi nói' }));
    expect(await screen.findByText('Luyện hội thoại')).toBeTruthy();

    const post = fetchMock.mock.calls.find(([url, init]) =>
      String(url) === '/api/conversations' && (init as RequestInit | undefined)?.method === 'POST');
    expect(JSON.parse(String((post?.[1] as RequestInit).body))).toEqual({ topicId: todayTopicId, durationMinutes: 15 });
  });

  it('bắt đầu buổi quay lại 2 phút với chủ đề buổi gần nhất và mở màn Luyện tập', async () => {
    const fetchMock = stubApi({
      conversations: [{
        id: conversationId, createdAt: '2026-11-09T08:00:00.000Z', topic: 'weekend-plans', topicTitle: 'Weekend plans',
      }],
      progress: {
        endedSessions: 1, totalTurns: 2, practiceDays: 1,
        lastPracticedAt: new Date(Date.now() - 4 * 86_400_000).toISOString(),
      },
      detail: {
        id: createdConversationId, createdAt: '2026-11-13T08:00:00.000Z', topic: 'weekend-plans',
        topicTitle: 'Weekend plans', durationMinutes: 2, turns: [],
      },
    });
    render(<App />);
    await screen.findByText('Chào learner_a');

    fireEvent.click(await screen.findByRole('button', { name: 'Bắt đầu 2 phút' }));
    expect(await screen.findByText('Luyện hội thoại')).toBeTruthy();
    await waitFor(() => expect(window.location.pathname).toBe('/practice'));

    const post = fetchMock.mock.calls.find(([url, init]) =>
      String(url) === '/api/conversations' && (init as RequestInit | undefined)?.method === 'POST');
    expect(JSON.parse(String((post?.[1] as RequestInit).body))).toEqual({ topicId: 'weekend-plans', durationMinutes: 2 });
  });

  it('hiện thông báo ngoại tuyến ở mọi màn hình', async () => {
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: false });
    stubApi();
    render(<App />);

    expect(await screen.findByText(/Bạn đang ngoại tuyến\. Hội thoại và dữ liệu đã tải vẫn đọc được/)).toBeTruthy();
    expect(await screen.findByText('Chào learner_a')).toBeTruthy();
  });
});

function restoreOnline() {
  Object.defineProperty(navigator, 'onLine', { configurable: true, value: true });
}

afterEach(() => {
  restoreOnline();
  window.history.replaceState(null, '', '/');
});
