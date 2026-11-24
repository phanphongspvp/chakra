import { describe, expect, it } from 'vitest';
import {
  conversationLevels, conversationLevelSchema, conversationPageSchema, conversationSchema, conversationSummarySchema,
  createConversationSchema, saveConversationNoteSchema,
  practiceProgressSchema, audioMimeTypeSchema, sendTurnSchema, sendTurnResponseSchema, setConversationLevelSchema, topicIds,
  translationResponseSchema, turnSchema,
} from './index.js';

const turnId = '00000000-0000-4000-8000-000000000015';
describe('hợp đồng hội thoại', () => {
  it('chọn thời lượng buổi 5/10/15 và mặc định 5 phút', () => {
    expect(createConversationSchema.parse({ topicId: topicIds[0], durationMinutes: 10 }).durationMinutes).toBe(10);
    expect(createConversationSchema.parse({ topicId: topicIds[0] }).durationMinutes).toBe(5);
    // Buổi quay lại sau thời gian nghỉ dùng 2 phút (CHAKRA-121), không có trong bộ chọn thường.
    expect(createConversationSchema.parse({ topicId: topicIds[0], durationMinutes: 2 }).durationMinutes).toBe(2);
    expect(createConversationSchema.safeParse({ topicId: topicIds[0], durationMinutes: 7 }).success).toBe(false);
    expect(createConversationSchema.safeParse({ topicId: topicIds[0], durationMinutes: 15, userId: turnId }).success).toBe(false);
  });
  it('buổi cũ thiếu thời lượng vẫn đọc thành 5 phút', () => {
    const base = { id: turnId, createdAt: '2026-11-04T00:00:00.000Z', topic: null, topicTitle: null, endedAt: null };
    expect(conversationSummarySchema.parse(base).durationMinutes).toBe(5);
    expect(conversationSummarySchema.parse({ ...base, durationMinutes: 15 }).durationMinutes).toBe(15);
    expect(conversationSummarySchema.safeParse({ ...base, durationMinutes: 7 }).success).toBe(false);
  });
  it('mức buổi luyện có ba CEFR A1/A2/B1, mặc định A1 và từ chối giá trị lạ (CHAKRA-149)', () => {
    const base = { id: turnId, createdAt: '2026-11-04T00:00:00.000Z', topic: null, topicTitle: null, endedAt: null };
    expect(conversationLevels).toEqual(['A1', 'A2', 'B1']);
    for (const level of conversationLevels) {
      expect(conversationLevelSchema.safeParse(level).success).toBe(true);
    }
    // Dải mức đã chốt chỉ A1–B1; không thêm B2.
    expect(conversationLevelSchema.safeParse('B2').success).toBe(false);
    expect(conversationLevelSchema.safeParse('standard').success).toBe(false);
    // Buổi cũ chưa có cột level vẫn đọc được với mức A1.
    expect(conversationSummarySchema.parse(base).level).toBe('A1');
    expect(conversationSummarySchema.parse({ ...base, level: 'B1' }).level).toBe('B1');
    expect(setConversationLevelSchema.parse({ level: 'A2' }).level).toBe('A2');
    expect(setConversationLevelSchema.safeParse({ level: 'A1', userId: turnId }).success).toBe(false);
    expect(setConversationLevelSchema.safeParse({ level: 'B2' }).success).toBe(false);
  });
  it('phản hồi lượt mang mức đã dùng và không còn trường tự điều chỉnh', () => {
    const response = { turnId, input: 'Hello!', status: 'replied' as const, answer: 'Hi!', level: 'A2' as const };
    expect(sendTurnResponseSchema.parse(response).level).toBe('A2');
    expect(sendTurnResponseSchema.safeParse({ ...response, autoAdjustedFrom: 'A1' }).success).toBe(false);
    expect(sendTurnResponseSchema.safeParse({ ...response, difficulty: 'easier' }).success).toBe(false);
  });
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
  it('lượt AI mang bản dịch tiếng Việt đã lưu, lượt chưa dịch đọc thành null', () => {
    const base = { turnId, input: 'Hello', status: 'replied' as const, answer: 'Hello! How are you?' };
    expect(turnSchema.parse(base).translation).toBeNull();
    expect(turnSchema.parse({ ...base, translation: 'Xin chào! Bạn khỏe không?' }).translation)
      .toBe('Xin chào! Bạn khỏe không?');
    expect(turnSchema.safeParse({ ...base, translation: '' }).success).toBe(false);
    expect(turnSchema.safeParse({ ...base, translation: 'x'.repeat(3001) }).success).toBe(false);
    expect(turnSchema.safeParse({ ...base, translation: 'Bản dịch', extra: true }).success).toBe(false);
  });
  it('phản hồi dịch chỉ trả bản dịch đã lưu hoặc trạng thái lỗi an toàn', () => {
    expect(translationResponseSchema.parse({
      turnId, status: 'done', translation: 'Xin chào!', retryable: false,
    }).translation).toBe('Xin chào!');
    expect(translationResponseSchema.parse({
      turnId, status: 'failed', reason: 'provider', translation: null, retryable: true,
    }).retryable).toBe(true);
    expect(translationResponseSchema.parse({
      turnId, status: 'unknown', reason: 'timeout', translation: null, retryable: false,
    }).status).toBe('unknown');
    // Kết quả chưa xác định không bao giờ được đánh dấu thử lại được.
    expect(translationResponseSchema.safeParse({
      turnId, status: 'unknown', reason: 'timeout', translation: null, retryable: true,
    }).success).toBe(false);
    expect(translationResponseSchema.safeParse({
      turnId, status: 'done', translation: '', retryable: false,
    }).success).toBe(false);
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
