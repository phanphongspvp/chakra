import { describe, expect, it } from 'vitest';
import { conversationSchema, sendTurnSchema, turnSchema } from './index.js';

const turnId = '00000000-0000-4000-8000-000000000015';
describe('hợp đồng hội thoại', () => {
  it('chuẩn hóa nội dung và từ chối giả mạo chủ sở hữu', () => {
    expect(sendTurnSchema.parse({ turnId, input: ' Hello! ' }).input).toBe('Hello!');
    expect(sendTurnSchema.safeParse({ turnId, input: 'Hi', userId: turnId }).success).toBe(false);
    expect(sendTurnSchema.safeParse({ turnId, input: '  ' }).success).toBe(false);
  });
  it('trạng thái thất bại không có answer, trạng thái replied phải có answer', () => {
    expect(turnSchema.safeParse({ turnId, input: 'Hi', status: 'failed', answer: null }).success).toBe(true);
    expect(turnSchema.safeParse({ turnId, input: 'Hi', status: 'replied', answer: null }).success).toBe(false);
    expect(turnSchema.safeParse({ turnId, input: 'Hi', status: 'unknown', answer: null }).success).toBe(true);
    expect(turnSchema.safeParse({ turnId, input: 'Hi', status: 'unknown', answer: 'x' }).success).toBe(false);
    expect(conversationSchema.safeParse({ id: turnId, createdAt: 'invalid', turns: [] }).success).toBe(false);
  });
});
