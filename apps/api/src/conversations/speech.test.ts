import { describe, expect, it } from 'vitest';
import { speechText } from './service.js';

describe('văn bản đưa cho TTS', () => {
  it('giữ nguyên câu trả lời ngắn', () => {
    expect(speechText('  Hi! Tell me more.  ', 400)).toBe('Hi! Tell me more.');
  });
  it('cắt ở ranh giới từ khi vượt giới hạn ký tự', () => {
    expect(speechText('Hello there, how are you today?', 17)).toBe('Hello there, how');
    expect(speechText('Short', 400)).toBe('Short');
  });
  it('không trả chuỗi rỗng khi câu trả lời rất dài không có khoảng trắng', () => {
    expect(speechText('a'.repeat(50), 10)).toBe('a'.repeat(10));
  });
});
