import { describe, expect, it } from 'vitest';
import { buildContext, estimateTokens, SYSTEM_PROMPT } from './context.js';

const limits = { maxInputTokens: 1500, contextTurns: 6 };
const turn = (n: number) => ({ input: `Question ${n}`, answer: `Answer ${n}` });

// Ví dụ người học A1–A2 (có lỗi ngữ pháp) để người review xem chỉ dẫn và ngữ cảnh gửi đi.
const a1a2Examples = ['I am like music.', 'Yesterday I go to market.', 'My name Lan, I from Vietnam.'];

describe('bộ tạo ngữ cảnh', () => {
  it('đặt lượt cũ → mới, xen kẽ user/assistant và kết thúc bằng đầu vào hiện tại', () => {
    const { messages } = buildContext([turn(1), turn(2)], 'Now', limits);
    expect(messages.map((message) => message.content)).toEqual(['Question 1', 'Answer 1', 'Question 2', 'Answer 2', 'Now']);
    expect(messages.map((message) => message.role)).toEqual(['user', 'assistant', 'user', 'assistant', 'user']);
  });

  it('chỉ lấy contextTurns lượt gần nhất', () => {
    const history = Array.from({ length: 10 }, (_, index) => turn(index + 1));
    const { messages } = buildContext(history, 'Now', { ...limits, contextTurns: 2 });
    expect(messages.map((message) => message.content)).toEqual(['Question 9', 'Answer 9', 'Question 10', 'Answer 10', 'Now']);
    expect(buildContext(history, 'Now', { ...limits, contextTurns: 0 }).messages).toHaveLength(1);
  });

  it('dừng khi vượt ngân sách token đầu vào và giữ phần gần nhất', () => {
    const big = { input: 'a'.repeat(1500), answer: 'b'.repeat(1500) };
    const { messages, inputTokens } = buildContext([big, turn(1)], 'Now', { maxInputTokens: 900, contextTurns: 6 });
    expect(messages.map((message) => message.content)).toEqual(['Question 1', 'Answer 1', 'Now']);
    expect(inputTokens).toBeLessThanOrEqual(900);
  });

  it('luôn giữ đầu vào dài nhất cho phép trong ngân sách tối thiểu', () => {
    const { messages, inputTokens } = buildContext([turn(1)], 'x'.repeat(2000), { maxInputTokens: 900, contextTurns: 6 });
    expect(messages.at(-1)?.content).toHaveLength(2000);
    expect(inputTokens).toBeLessThanOrEqual(900);
  });

  it('ví dụ A1–A2: chỉ dẫn không sửa lỗi và yêu cầu trả lời ngắn; đầu vào học viên giữ nguyên', () => {
    expect(SYSTEM_PROMPT).toMatch(/A1-A2/);
    expect(SYSTEM_PROMPT).toMatch(/Never correct/);
    expect(SYSTEM_PROMPT).toMatch(/under 30 words/);
    for (const example of a1a2Examples) expect(buildContext([], example, limits).messages).toEqual([{ role: 'user', content: example }]);
  });

  it('ước lượng token bảo thủ và không âm', () => {
    expect(estimateTokens('')).toBe(0);
    expect(estimateTokens('abcd')).toBe(2);
  });
});
