import { act, fireEvent, renderHook, waitFor } from '@testing-library/react';
import { StrictMode, type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { useSession } from './useSession';

const profile = () => ({
  user: { id: '00000000-0000-4000-8000-000000000010', username: 'learner_a', createdAt: '2026-10-19T00:00:00.000Z' },
  expiresAt: new Date(Date.now() + 3600000).toISOString(),
});
const response = (value = profile()) => new Response(JSON.stringify(value));

describe('phiên đăng nhập', () => {
  it('không kẹt trạng thái kiểm tra phiên trong StrictMode', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{}', { status: 401 })));
    const wrapper = ({ children }: { children: ReactNode }) => <StrictMode>{children}</StrictMode>;
    const { result } = renderHook(() => useSession(), { wrapper });

    await waitFor(() => expect(result.current.checking).toBe(false));
    expect(result.current.session).toBeNull();
  });

  it('kiểm tra phiên lúc tải và giữ hồ sơ khi tải lại', async () => {
    const fetchMock = vi.fn().mockResolvedValue(response());
    vi.stubGlobal('fetch', fetchMock);
    const { result } = renderHook(() => useSession());

    expect(result.current.checking).toBe(true);
    await waitFor(() => expect(result.current.session?.user.username).toBe('learner_a'));
    expect(fetchMock).toHaveBeenCalledWith('/api/auth/me', expect.objectContaining({ cache: 'no-store', credentials: 'include' }));
  });

  it('đăng nhập rồi đăng xuất và xóa dữ liệu riêng tư', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(new Response('{}', { status: 401 }))
      .mockResolvedValueOnce(response()).mockResolvedValueOnce(new Response(null, { status: 204 }));
    vi.stubGlobal('fetch', fetchMock);
    const { result } = renderHook(() => useSession());
    await waitFor(() => expect(result.current.checking).toBe(false));

    await act(async () => { await result.current.login('learner_a', 'fake-testing-password-only-123'); });
    expect(result.current.session?.user.username).toBe('learner_a');

    await act(async () => { await result.current.logout(); });
    expect(result.current.session).toBeNull();
    expect(fetchMock.mock.calls.map(([path]) => path)).toEqual(['/api/auth/me', '/api/auth/login', '/api/auth/logout']);
  });

  it.each([401, 429, 503])('hiển thị lỗi đăng nhập HTTP %s', async (status) => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(new Response('{}', { status: 401 }))
      .mockResolvedValueOnce(new Response('{}', { status })));
    const { result } = renderHook(() => useSession());
    await waitFor(() => expect(result.current.checking).toBe(false));

    await act(async () => { await result.current.login('learner_a', 'fake-testing-password-only-123'); });

    expect(result.current.message).toContain(status === 429 ? 'quá nhiều lần' : 'Tên đăng nhập hoặc mật khẩu chưa đúng');
    expect(result.current.session).toBeNull();
  });

  it('xóa hồ sơ khi quay lại tab và phiên đã bị thu hồi', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(response()).mockResolvedValueOnce(new Response('{}', { status: 401 })));
    const { result } = renderHook(() => useSession());
    await waitFor(() => expect(result.current.session?.user.username).toBe('learner_a'));

    act(() => { fireEvent.focus(window); });

    await waitFor(() => {
      expect(result.current.session).toBeNull();
      expect(result.current.checking).toBe(false);
    });
  });

  it('tự xóa hồ sơ đúng thời hạn phiên', async () => {
    vi.useFakeTimers();
    const value = profile();
    value.expiresAt = new Date(Date.now() + 1000).toISOString();
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response(value)));
    const { result } = renderHook(() => useSession());
    await act(async () => { await vi.advanceTimersByTimeAsync(0); });
    expect(result.current.session?.user.username).toBe('learner_a');

    await act(async () => { await vi.advanceTimersByTimeAsync(1000); });

    expect(result.current.session).toBeNull();
    expect(result.current.message).toContain('hết hạn');
  });

  it('đăng xuất lỗi mạng xóa dữ liệu nhưng báo chưa thu hồi và cho thử lại', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(response())
      .mockRejectedValueOnce(new TypeError('network')).mockResolvedValueOnce(new Response(null, { status: 204 })));
    const { result } = renderHook(() => useSession());
    await waitFor(() => expect(result.current.session?.user.username).toBe('learner_a'));

    await act(async () => { await result.current.logout(); });
    expect(result.current.session).toBeNull();
    expect(result.current.logoutFailed).toBe(true);
    expect(result.current.message).toContain('Chưa xác nhận');

    await act(async () => { await result.current.logout(); });
    expect(result.current.logoutFailed).toBe(false);
    expect(result.current.message).toBe('');
  });

  it('quay lại tab trong lúc chờ đăng xuất không làm hồ sơ hiện lại', async () => {
    let finishLogout!: (value: Response) => void;
    const fetchMock = vi.fn().mockResolvedValueOnce(response())
      .mockImplementationOnce(() => new Promise<Response>((resolve) => { finishLogout = resolve; }))
      .mockResolvedValue(response());
    vi.stubGlobal('fetch', fetchMock);
    const { result } = renderHook(() => useSession());
    await waitFor(() => expect(result.current.session?.user.username).toBe('learner_a'));

    let pending!: Promise<void>;
    act(() => { pending = result.current.logout(); });
    await act(async () => { fireEvent.focus(window); });
    expect(result.current.session).toBeNull();

    await act(async () => { finishLogout(new Response(null, { status: 204 })); await pending; });
    expect(result.current.session).toBeNull();
  });
});
