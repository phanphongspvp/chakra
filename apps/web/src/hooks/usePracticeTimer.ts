import { useCallback, useEffect, useState } from 'react';
import { defaultConversationDurationMinutes, type ConversationDurationMinutes } from '@companion/shared';

/** Mốc bắt đầu tính theo tab: tải lại trang vẫn giữ thời gian đã luyện của đúng buổi. */
export const practiceTimerStoragePrefix = 'chakra.practice.started.';

function readStartedAt(sessionId: string): number | null {
  try {
    const value = Number(sessionStorage.getItem(`${practiceTimerStoragePrefix}${sessionId}`));
    return Number.isFinite(value) && value > 0 ? value : null;
  } catch {
    // Trình duyệt chặn storage: đồng hồ vẫn chạy nhưng bắt đầu lại từ lúc mở buổi.
    return null;
  }
}

function writeStartedAt(sessionId: string, value: number) {
  try {
    sessionStorage.setItem(`${practiceTimerStoragePrefix}${sessionId}`, String(value));
  } catch {
    // Không lưu được thì chỉ mất mốc khi tải lại; không làm hỏng buổi luyện.
  }
}

/** Xóa mốc của buổi đã kết thúc để tab không giữ dữ liệu không còn dùng. */
export function clearPracticeTimer(sessionId: string | null) {
  if (!sessionId) return;
  try {
    sessionStorage.removeItem(`${practiceTimerStoragePrefix}${sessionId}`);
  } catch {
    // Không xóa được cũng không ảnh hưởng hiển thị.
  }
}

const secondsSince = (startedAt: number) => Math.max(0, Math.floor((Date.now() - startedAt) / 1000));

/**
 * Trạng thái đồng hồ cho màn Luyện tập. Buổi đã kết thúc hoặc màn nhận xét thì dừng và ẩn;
 * buổi cũ chưa có thời lượng dùng mốc mặc định 5 phút.
 */
export function practiceTimerState(conversation: { id: string; durationMinutes: number; endedAt: string | null } | null, locked: boolean) {
  // Buổi đang mở (chưa kết thúc, không ở màn nhận xét) mới hiện và chạy đồng hồ.
  const running = conversation !== null && !locked;
  return {
    sessionId: conversation?.id ?? null,
    duration: (conversation?.durationMinutes ?? defaultConversationDurationMinutes) as ConversationDurationMinutes,
    ended: conversation?.endedAt != null,
    active: running,
  };
}

export type PracticeTimerState = {
  elapsedSeconds: number;
  targetSeconds: number;
  reached: boolean;
  overtimeSeconds: number;
  continued: boolean;
  continuePractice: () => void;
};

/**
 * Đồng hồ phiên chỉ ở trình duyệt: server vẫn là nguồn dữ liệu của thời lượng mục tiêu,
 * hook không tự kết thúc buổi và không chặn gửi lượt khi đã qua mốc.
 */
export function usePracticeTimer(sessionId: string | null, durationMinutes: ConversationDurationMinutes, active: boolean, ended = false): PracticeTimerState {
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [continued, setContinued] = useState(false);

  useEffect(() => {
    if (!sessionId) {
      setStartedAt(null);
      setElapsedSeconds(0);
      setContinued(false);
      return;
    }
    const stored = readStartedAt(sessionId);
    const start = stored ?? Date.now();
    if (stored === null) writeStartedAt(sessionId, start);
    setStartedAt(start);
    setElapsedSeconds(secondsSince(start));
    setContinued(false);
  }, [sessionId]);

  useEffect(() => {
    if (!active || startedAt === null || sessionId === null) return;
    const tick = () => {
      // Tính theo đồng hồ thay vì đếm số lần hẹn giờ: trình duyệt có thể hoãn timer ở nền.
      setElapsedSeconds(secondsSince(startedAt));
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [active, startedAt, sessionId]);

  useEffect(() => {
    if (ended) clearPracticeTimer(sessionId);
  }, [ended, sessionId]);

  const targetSeconds = durationMinutes * 60;
  const continuePractice = useCallback(() => setContinued(true), []);

  return {
    elapsedSeconds,
    targetSeconds,
    reached: elapsedSeconds >= targetSeconds,
    overtimeSeconds: Math.max(0, elapsedSeconds - targetSeconds),
    continued,
    continuePractice,
  };
}
