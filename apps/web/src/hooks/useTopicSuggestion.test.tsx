import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useTopicSuggestion } from './useTopicSuggestion';

const today = () => new Response(JSON.stringify({ date: '2026-11-04', topicId: 'ordering-coffee' }));

describe('chủ đề gợi ý hôm nay', () => {
  it('tải gợi ý từ API và xoay sang chủ đề kế tiếp trong danh sách tĩnh', async () => {
    const fetchMock = vi.fn().mockResolvedValue(today());
    vi.stubGlobal('fetch', fetchMock);
    const { result } = renderHook(() => useTopicSuggestion());

    expect(result.current.state).toBe('loading');
    await waitFor(() => expect(result.current.state).toBe('ready'));
    expect(result.current.topic?.title).toBe('Ordering coffee');
    expect(fetchMock).toHaveBeenCalledWith('/api/topics/today', expect.objectContaining({ signal: expect.any(AbortSignal) }));

    act(() => result.current.rotate());
    expect(result.current.topic?.id).toBe('travel-plans');
  });

  it('báo lỗi khi không tải được và phục hồi khi thử lại', async () => {
    const fetchMock = vi.fn()
      .mockRejectedValueOnce(new TypeError('network'))
      .mockResolvedValueOnce(today());
    vi.stubGlobal('fetch', fetchMock);
    const { result } = renderHook(() => useTopicSuggestion());

    await waitFor(() => expect(result.current.state).toBe('error'));
    expect(result.current.topic).toBeNull();

    act(() => result.current.reload());
    await waitFor(() => expect(result.current.state).toBe('ready'));
    expect(result.current.topic?.id).toBe('ordering-coffee');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('không gọi API khi chưa đăng nhập và xóa chủ đề cũ khi đăng xuất', async () => {
    const fetchMock = vi.fn().mockResolvedValue(today());
    vi.stubGlobal('fetch', fetchMock);
    const { result, rerender } = renderHook(({ enabled }) => useTopicSuggestion(enabled), {
      initialProps: { enabled: false },
    });

    expect(fetchMock).not.toHaveBeenCalled();
    expect(result.current.state).toBe('loading');

    rerender({ enabled: true });
    await waitFor(() => expect(result.current.state).toBe('ready'));
    expect(result.current.topic?.id).toBe('ordering-coffee');

    rerender({ enabled: false });
    await waitFor(() => expect(result.current.topic).toBeNull());
  });
});
