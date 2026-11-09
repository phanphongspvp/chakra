import { describe, expect, it } from 'vitest';
import { conversationFeedbackSchema, conversationSchema, conversationSummarySchema, feedbackContentSchema } from './index.js';

const id = '00000000-0000-4000-8000-000000000015';
const done = {
  status: 'done',
  reason: null,
  retryable: false,
  priority: 'Dùng thì quá khứ cho hành động đã xong',
  explanation: 'Câu trả lời cần động từ ở thì quá khứ vì hành động đã xảy ra.',
  example: 'I went to school yesterday.',
};

describe('hợp đồng góp ý cuối buổi', () => {
  it('chỉ nhận góp ý hoàn tất khi có đủ điểm sửa, giải thích và ví dụ', () => {
    expect(conversationFeedbackSchema.safeParse(done).success).toBe(true);
    for (const field of ['priority', 'explanation', 'example']) {
      expect(conversationFeedbackSchema.safeParse({ ...done, [field]: null }).success).toBe(false);
      expect(conversationFeedbackSchema.safeParse({ ...done, [field]: '   ' }).success).toBe(false);
      expect(conversationFeedbackSchema.safeParse({ ...done, [field]: 'x'.repeat(601) }).success).toBe(false);
    }
    expect(conversationFeedbackSchema.safeParse({ ...done, status: 'done', reason: 'quota' }).success).toBe(false);
    expect(conversationFeedbackSchema.safeParse({ ...done, extra: true }).success).toBe(false);
  });

  it('chỉ cho thử lại khi lần trước thất bại an toàn', () => {
    const failed = { status: 'failed', reason: 'quota', retryable: true, priority: null, explanation: null, example: null };
    expect(conversationFeedbackSchema.safeParse(failed).success).toBe(true);
    expect(conversationFeedbackSchema.safeParse({ ...failed, reason: 'provider' }).success).toBe(true);
    expect(conversationFeedbackSchema.safeParse({ ...failed, reason: 'empty', retryable: true }).success).toBe(false);
    expect(conversationFeedbackSchema.safeParse({ ...failed, reason: 'empty', retryable: false }).success).toBe(true);
    expect(conversationFeedbackSchema.safeParse({ status: 'unknown', reason: 'timeout', retryable: true, priority: null, explanation: null, example: null }).success).toBe(false);
    expect(conversationFeedbackSchema.safeParse({ status: 'unknown', reason: 'timeout', retryable: false, priority: null, explanation: null, example: null }).success).toBe(true);
    expect(conversationFeedbackSchema.safeParse({ status: 'pending', reason: null, retryable: false, priority: null, explanation: null, example: null }).success).toBe(true);
  });

  it('nội dung góp ý do AI trả về có giới hạn độ dài và không nhận trường lạ', () => {
    const content = { priority: done.priority, explanation: done.explanation, example: done.example };
    expect(feedbackContentSchema.parse(content)).toEqual(content);
    expect(feedbackContentSchema.safeParse({ ...content, score: 10 }).success).toBe(false);
    expect(feedbackContentSchema.safeParse({ ...content, priority: '' }).success).toBe(false);
  });

  it('buổi cũ không có endedAt/feedback vẫn đọc được; API mới trả null rõ ràng', () => {
    expect(conversationSummarySchema.parse({ id, createdAt: '2026-11-04T00:00:00.000Z', topic: null, topicTitle: null }).endedAt).toBeNull();
    expect(conversationSchema.parse({ id, createdAt: '2026-11-04T00:00:00.000Z', topic: null, topicTitle: null, turns: [] }).feedback).toBeNull();
    expect(conversationSummarySchema.safeParse({ id, createdAt: '2026-11-04T00:00:00.000Z', topic: null, topicTitle: null, endedAt: 'not-a-date' }).success).toBe(false);
  });
});
