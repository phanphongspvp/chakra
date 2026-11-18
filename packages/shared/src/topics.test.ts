import { describe, expect, it } from 'vitest';
import { conversationSummarySchema, createConversationSchema, dailyTopicId, dailyTopicResponseSchema, topicById, topicIds, topicIdSchema, topics } from './index.js';

describe('danh sách chủ đề tĩnh', () => {
  it('có đủ mã, tiêu đề, mô tả ngắn và trình độ A1–B1, không trùng mã', () => {
    expect(topics.length).toBeGreaterThanOrEqual(6);
    expect(new Set(topicIds).size).toBe(topics.length);
    for (const topic of topics) {
      expect(topic.id).toMatch(/^[a-z0-9][a-z0-9-]{0,63}$/);
      expect(topic.title.length).toBeGreaterThan(0);
      expect(topic.title.length).toBeLessThanOrEqual(80);
      expect(topic.description.length).toBeGreaterThan(0);
      expect(topic.description.length).toBeLessThanOrEqual(160);
      expect(['A1', 'A2', 'B1']).toContain(topic.level);
    }
  });

  it('chỉ nhận mã chủ đề có trong danh sách', () => {
    for (const id of topicIds) expect(topicIdSchema.safeParse(id).success).toBe(true);
    for (const id of ['', 'Morning routines', 'unknown-topic', '../morning-routines']) {
      expect(topicIdSchema.safeParse(id).success).toBe(false);
    }
  });

  it('tra cứu chủ đề và bỏ qua giá trị rỗng hoặc lạ', () => {
    expect(topicById(topicIds[0])?.id).toBe(topicIds[0]);
    expect(topicById(null)).toBeUndefined();
    expect(topicById('missing')).toBeUndefined();
  });
});

describe('chọn chủ đề theo ngày', () => {
  it('ổn định với cùng người dùng và cùng ngày', () => {
    expect(dailyTopicId('user-a', '2026-11-04')).toBe(dailyTopicId('user-a', '2026-11-04'));
    expect(dailyTopicId('user-b', '2026-11-04')).toBe(dailyTopicId('user-b', '2026-11-04'));
  });

  it('luôn trả chủ đề trong danh sách và thay đổi khi đổi ngày hoặc người dùng', () => {
    const seen = new Set<string>();
    for (let day = 0; day < 14; day++) {
      for (const seed of ['user-a', 'user-b']) {
        const id = dailyTopicId(seed, `2026-11-${String(day + 1).padStart(2, '0')}`);
        expect(topicIds).toContain(id);
        seen.add(id);
      }
    }
    expect(seen.size).toBeGreaterThan(1);
  });

  it('hợp đồng phản hồi chủ đề hôm nay chỉ nhận ngày và mã hợp lệ', () => {
    expect(dailyTopicResponseSchema.safeParse({ date: '2026-11-04', topicId: topicIds[0] }).success).toBe(true);
    expect(dailyTopicResponseSchema.safeParse({ date: '04/11/2026', topicId: topicIds[0] }).success).toBe(false);
    expect(dailyTopicResponseSchema.safeParse({ date: '2026-11-04', topicId: 'missing' }).success).toBe(false);
    expect(dailyTopicResponseSchema.safeParse({ date: '2026-11-04', topicId: topicIds[0], userId: 'x' }).success).toBe(false);
  });
});

describe('chủ đề trong hợp đồng buổi học', () => {
  it('tạo buổi phải chọn chủ đề trong danh sách và không nhận trường lạ', () => {
    expect(createConversationSchema.parse({ topicId: topicIds[0] })).toEqual({ topicId: topicIds[0], durationMinutes: 5 });
    expect(createConversationSchema.safeParse({}).success).toBe(false);
    expect(createConversationSchema.safeParse({ topicId: 'missing' }).success).toBe(false);
    expect(createConversationSchema.safeParse({ topicId: topicIds[0], userId: 'x' }).success).toBe(false);
  });

  it('buổi cũ không có chủ đề vẫn đọc được', () => {
    expect(conversationSummarySchema.safeParse({ id: '00000000-0000-4000-8000-000000000015', createdAt: '2026-11-04T00:00:00.000Z', topic: null, topicTitle: null }).success).toBe(true);
    expect(conversationSummarySchema.safeParse({ id: '00000000-0000-4000-8000-000000000015', createdAt: '2026-11-04T00:00:00.000Z', topic: topicIds[0], topicTitle: topics[0].title }).success).toBe(true);
    expect(conversationSummarySchema.safeParse({ id: '00000000-0000-4000-8000-000000000015', createdAt: '2026-11-04T00:00:00.000Z', topic: 'retired-topic', topicTitle: 'Retired topic' }).success).toBe(true);
    expect(conversationSummarySchema.safeParse({ id: '00000000-0000-4000-8000-000000000015', createdAt: '2026-11-04T00:00:00.000Z', topic: 'Invalid Topic', topicTitle: null }).success).toBe(false);
    expect(conversationSummarySchema.safeParse({ id: '00000000-0000-4000-8000-000000000015', createdAt: '2026-11-04T00:00:00.000Z', topic: topicIds[0], topicTitle: '' }).success).toBe(false);
    expect(conversationSummarySchema.safeParse({ id: '00000000-0000-4000-8000-000000000015', createdAt: '2026-11-04T00:00:00.000Z', topic: topicIds[0] }).success).toBe(false);
  });
});
