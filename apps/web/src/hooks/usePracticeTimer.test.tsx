import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { usePracticeTimer } from './usePracticeTimer';

const sessionId = '00000000-0000-4000-8000-000000000118';

describe('đồng hồ buổi luyện', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-13T08:00:00.000Z'));
    sessionStorage.clear();
  });
  afterEach(() => {
    vi.useRealTimers();
    sessionStorage.clear();
  });

  it('đếm thời gian đã luyện, báo mốc và cho tiếp tục vượt mốc', () => {
    const { result } = renderHook(() => usePracticeTimer(sessionId, 5, true));
    expect(result.current.elapsedSeconds).toBe(0);
    expect(result.current.targetSeconds).toBe(300);
    expect(result.current.reached).toBe(false);

    act(() => { vi.advanceTimersByTime(300_000); });
    expect(result.current.elapsedSeconds).toBe(300);
    expect(result.current.reached).toBe(true);
    expect(result.current.overtimeSeconds).toBe(0);

    act(() => { result.current.continuePractice(); });
    act(() => { vi.advanceTimersByTime(90_000); });
    expect(result.current.continued).toBe(true);
    expect(result.current.overtimeSeconds).toBe(90);

    // Không tự kết thúc: hook chỉ trả số liệu và vẫn đếm tiếp sau khi người học chọn tiếp tục.
    act(() => { vi.advanceTimersByTime(60_000); });
    expect(result.current.elapsedSeconds).toBe(450);
  });

  it('tải lại trang vẫn giữ thời gian đã luyện của buổi', () => {
    const first = renderHook(() => usePracticeTimer(sessionId, 10, true));
    act(() => { vi.advanceTimersByTime(65_000); });
    expect(first.result.current.elapsedSeconds).toBe(65);
    first.unmount();

    // Thời gian trôi qua lúc trang đang tải lại vẫn được tính từ mốc đã lưu.
    act(() => { vi.advanceTimersByTime(5_000); });
    const second = renderHook(() => usePracticeTimer(sessionId, 10, true));
    expect(second.result.current.elapsedSeconds).toBe(70);
    expect(second.result.current.targetSeconds).toBe(600);
  });
});
