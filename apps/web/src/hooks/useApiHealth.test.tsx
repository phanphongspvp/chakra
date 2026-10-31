import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useApiHealth } from './useApiHealth';

describe('trạng thái kết nối API', () => {
  it('hiển thị đang kiểm tra rồi xác nhận phản hồi đúng schema qua proxy', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ status: 'ok' })));
    vi.stubGlobal('fetch', fetchMock);

    const { result } = renderHook(() => useApiHealth());

    expect(result.current.state).toBe('loading');
    await waitFor(() => expect(result.current.state).toBe('ready'));
    expect(fetchMock).toHaveBeenCalledWith('/api/health', { signal: expect.any(AbortSignal) });
  });

  it.each([
    ['lỗi mạng', () => Promise.reject(new TypeError('Failed to fetch'))],
    ['lỗi HTTP', () => Promise.resolve(new Response('{}', { status: 503 }))],
    ['sai hợp đồng', () => Promise.resolve(new Response('{"status":"down"}'))],
    ['JSON hỏng', () => Promise.resolve(new Response('not JSON'))],
  ])('hiển thị không khả dụng khi %s', async (_label, response) => {
    vi.stubGlobal('fetch', vi.fn().mockImplementation(response));
    const { result } = renderHook(() => useApiHealth());

    await waitFor(() => expect(result.current.state).toBe('unavailable'));
  });

  it('phục hồi khi người học kiểm tra lại', async () => {
    const fetchMock = vi.fn()
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(new Response('{"status":"ok"}'));
    vi.stubGlobal('fetch', fetchMock);
    const { result } = renderHook(() => useApiHealth());

    await waitFor(() => expect(result.current.state).toBe('unavailable'));
    act(() => result.current.checkAgain());

    await waitFor(() => expect(result.current.state).toBe('ready'));
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('dừng chờ sau năm giây khi API không phản hồi', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('fetch', vi.fn((_url: string, { signal }: RequestInit) => new Promise((_resolve, reject) => {
      signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), { once: true });
    })));
    const { result } = renderHook(() => useApiHealth());

    await act(async () => { await vi.advanceTimersByTimeAsync(5_000); });

    expect(result.current.state).toBe('unavailable');
  });

  it('hủy yêu cầu đang chờ khi rời trang', async () => {
    const fetchMock = vi.fn().mockImplementation(() => new Promise(() => {}));
    vi.stubGlobal('fetch', fetchMock);
    const { unmount } = renderHook(() => useApiHealth());
    const signal = fetchMock.mock.calls[0]?.[1].signal as AbortSignal;

    unmount();

    await waitFor(() => expect(signal.aborted).toBe(true));
  });
});
