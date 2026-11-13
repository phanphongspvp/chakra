import { describe, expect, it } from 'vitest';
import type { ConversationListItem, PracticeProgress, Topic } from '@companion/shared';
import { comebackTopic, isComebackSkipped, shouldOfferComeback, skipComebackToday } from './comeback';

const now = new Date('2026-11-13T09:00:00.000Z');
const emptyProgress: PracticeProgress = { endedSessions: 0, totalTurns: 0, practiceDays: 0, lastPracticedAt: null };

describe('thẻ quay lại nhẹ nhàng', () => {
  it('không gợi ý khi chưa từng luyện', () => {
    expect(shouldOfferComeback(emptyProgress, now)).toBe(false);
  });

  it('gợi ý đúng ngưỡng 3 ngày theo ngày UTC', () => {
    const practiced = (lastPracticedAt: string): PracticeProgress => ({ ...emptyProgress, practiceDays: 1, lastPracticedAt });
    expect(shouldOfferComeback(practiced('2026-11-10T09:00:00.000Z'), now)).toBe(true);
    expect(shouldOfferComeback(practiced('2026-11-11T09:00:00.000Z'), now)).toBe(false);
    // Đủ 3 ngày UTC dù chưa đủ 72 giờ: lần luyện 23:30 ngày 10, hiện tại 00:30 ngày 13.
    expect(shouldOfferComeback(practiced('2026-11-10T23:30:00.000Z'), new Date('2026-11-13T00:30:00.000Z'))).toBe(true);
  });

  it('chỉ bỏ qua thẻ trong ngày và chịu được trình duyệt chặn localStorage', () => {
    const values = new Map<string, string>();
    const storage = {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => { values.set(key, value); },
    };
    expect(isComebackSkipped(storage, now)).toBe(false);
    skipComebackToday(storage, now);
    expect(isComebackSkipped(storage, now)).toBe(true);
    expect(isComebackSkipped(storage, new Date('2026-11-14T00:00:00.000Z'))).toBe(false);

    const blocked = {
      getItem: () => { throw new Error('blocked'); },
      setItem: () => { throw new Error('blocked'); },
    };
    expect(isComebackSkipped(blocked, now)).toBe(false);
    expect(() => skipComebackToday(blocked, now)).not.toThrow();
    expect(isComebackSkipped(null, now)).toBe(false);
  });

  it('chọn chủ đề buổi gần nhất, thiếu tiêu đề thì dùng chủ đề hôm nay', () => {
    const todayTopic: Topic = { id: 'ordering-coffee', title: 'Ordering coffee', description: 'At a café.', level: 'A2' };
    const item = (topic: string | null, topicTitle: string | null): ConversationListItem => ({
      id: '00000000-0000-4000-8000-000000000015', createdAt: '2026-11-09T08:00:00.000Z',
      topic, topicTitle, endedAt: null, durationMinutes: 5, difficulty: 'standard', turnCount: 2, feedbackStatus: null,
    });
    expect(comebackTopic([item('weekend-plans', 'Weekend plans')], todayTopic))
      .toEqual({ id: 'weekend-plans', title: 'Weekend plans' });
    expect(comebackTopic([item('morning-routines', null)], todayTopic))
      .toEqual({ id: 'ordering-coffee', title: 'Ordering coffee' });
    expect(comebackTopic([], todayTopic)).toEqual({ id: 'ordering-coffee', title: 'Ordering coffee' });
    expect(comebackTopic([], null)).toBeNull();
  });
});
