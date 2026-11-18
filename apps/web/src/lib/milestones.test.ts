import { describe, expect, it } from 'vitest';
import type { PracticeProgress } from '@companion/shared';
import {
  celebrationFor, markMilestonesSeen, readSeenMilestones, reachedMilestones,
} from './milestones';

const progress = (endedSessions: number, practiceDays: number): PracticeProgress => ({
  endedSessions,
  totalTurns: endedSessions * 2,
  practiceDays,
  lastPracticedAt: endedSessions > 0 ? '2026-11-13T08:00:00.000Z' : null,
});

const memoryStorage = () => {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); },
  };
};

describe('Mốc luyện tập', () => {
  it('chỉ trả mốc đã đạt, không trả mốc chưa tới ngưỡng', () => {
    expect(reachedMilestones(progress(0, 0))).toEqual([]);
    expect(reachedMilestones(progress(1, 1))).toEqual(['first-session']);
    expect(reachedMilestones(progress(4, 2))).toEqual(['first-session']);
    expect(reachedMilestones(progress(5, 2))).toEqual(['first-session', 'sessions-5']);
    expect(reachedMilestones(progress(9, 6))).toEqual(['first-session', 'sessions-5', 'days-3']);
    expect(reachedMilestones(progress(10, 7))).toEqual([
      'first-session', 'sessions-5', 'sessions-10', 'days-3', 'days-7',
    ]);
    // Đúng ngưỡng ngày: 3 ngày đạt, 2 ngày chưa; 7 ngày đạt, 6 ngày chưa.
    expect(reachedMilestones(progress(0, 2))).toEqual([]);
    expect(reachedMilestones(progress(0, 3))).toEqual(['days-3']);
    expect(reachedMilestones(progress(0, 6))).toEqual(['days-3']);
    expect(reachedMilestones(progress(0, 7))).toEqual(['days-3', 'days-7']);
  });

  it('chúc mốc buổi mới nhất rồi mới tới mốc ngày, và bỏ qua mốc đã xem', () => {
    expect(celebrationFor(progress(5, 3), [])).toBe('sessions-5');
    expect(celebrationFor(progress(5, 3), ['first-session', 'sessions-5'])).toBe('days-3');
    expect(celebrationFor(progress(10, 7), ['first-session', 'sessions-5', 'sessions-10', 'days-3', 'days-7'])).toBeNull();
    expect(celebrationFor(progress(0, 0), [])).toBeNull();
  });

  it('lưu mốc đã xem theo từng người dùng và chịu được dữ liệu hỏng', () => {
    const storage = memoryStorage();
    expect(readSeenMilestones(storage, 'learner-a')).toEqual([]);
    markMilestonesSeen(storage, 'learner-a', ['first-session', 'sessions-5']);

    expect(readSeenMilestones(storage, 'learner-a')).toEqual(['first-session', 'sessions-5']);
    expect(readSeenMilestones(storage, 'learner-b')).toEqual([]);

    storage.setItem('chakra.milestonesSeen.learner-c', '{"broken":true}');
    expect(readSeenMilestones(storage, 'learner-c')).toEqual([]);
  });

  it('không ném lỗi khi trình duyệt chặn localStorage', () => {
    const blocked = {
      getItem: () => { throw new Error('blocked'); },
      setItem: () => { throw new Error('blocked'); },
    };
    expect(readSeenMilestones(blocked, 'learner-a')).toEqual([]);
    expect(() => markMilestonesSeen(blocked, 'learner-a', ['days-3'])).not.toThrow();
    expect(readSeenMilestones(null, 'learner-a')).toEqual([]);
  });
});
