import { describe, expect, it } from 'vitest';
import { audioMimeTypeSchema, conversationSchema, sendTurnSchema, turnSchema } from './index.js';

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
    expect(turnSchema.safeParse({ turnId, input: 'Hi', status: 'transcribed', answer: null }).success).toBe(true);
    expect(turnSchema.safeParse({ turnId, input: 'Hi', status: 'transcribed', answer: 'x' }).success).toBe(false);
    expect(conversationSchema.safeParse({ id: turnId, createdAt: 'invalid', turns: [] }).success).toBe(false);
  });
  it('chỉ nhận ba định dạng âm thanh của trình duyệt', () => {
    for (const mime of ['audio/webm', 'audio/ogg', 'audio/mp4']) expect(audioMimeTypeSchema.safeParse(mime).success).toBe(true);
    for (const mime of ['audio/wav', 'audio/webm;codecs=opus', 'video/webm', 'audio/mpeg']) expect(audioMimeTypeSchema.safeParse(mime).success).toBe(false);
  });
});
