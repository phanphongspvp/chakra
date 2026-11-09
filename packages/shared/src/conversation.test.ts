import { describe, expect, it } from 'vitest';
import {
  conversationPageSchema, conversationSchema, saveConversationNoteSchema, practiceProgressSchema, audioMimeTypeSchema, sendTurnSchema, turnSchema,
} from './index.js';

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
  it('trang lịch sử có tổng, con trỏ và trạng thái góp ý', () => {
    const id = '00000000-0000-4000-8000-000000000014';
    expect(conversationPageSchema.parse({
      items: [{
        id, createdAt: '2026-11-09T10:00:00.000Z', topic: null, topicTitle: null,
        endedAt: null, turnCount: 0, feedbackStatus: null,
      }],
      nextCursor: id,
      total: 21,
    }).items[0]?.turnCount).toBe(0);
    expect(conversationPageSchema.safeParse({ items: [], nextCursor: id, total: -1 }).success).toBe(false);
    expect(conversationPageSchema.safeParse({ items: [], nextCursor: id, total: 0, extra: true }).success).toBe(false);
  });
  it('ghi chú cắt khoảng trắng, giới hạn độ dài và không nhận trường lạ', () => {
    expect(saveConversationNoteSchema.parse({ content: '  Từ vựng mới  ' }).content).toBe('Từ vựng mới');
    expect(saveConversationNoteSchema.safeParse({ content: '   ' }).success).toBe(false);
    expect(saveConversationNoteSchema.safeParse({ content: 'x'.repeat(2001) }).success).toBe(false);
    expect(saveConversationNoteSchema.safeParse({ content: 'Ghi chú', userId: turnId }).success).toBe(false);
  });
  it('khung tiến bộ chỉ nhận số không âm và thời điểm ISO', () => {
    expect(practiceProgressSchema.parse({
      endedSessions: 2, totalTurns: 7, practiceDays: 2, lastPracticedAt: '2026-11-09T10:00:00.000Z',
    }).endedSessions).toBe(2);
    expect(practiceProgressSchema.safeParse({
      endedSessions: -1, totalTurns: 0, practiceDays: 0, lastPracticedAt: null,
    }).success).toBe(false);
    expect(practiceProgressSchema.safeParse({
      endedSessions: 0, totalTurns: 0, practiceDays: 0, lastPracticedAt: 'not-a-date',
    }).success).toBe(false);
  });
});
