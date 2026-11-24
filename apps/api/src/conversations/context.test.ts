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

  it('câu mở trung tính, không sửa lỗi và yêu cầu trả lời ngắn; đầu vào học viên giữ nguyên', () => {
    expect(SYSTEM_PROMPT).not.toMatch(/A1-A2/);
    expect(SYSTEM_PROMPT).toMatch(/Never correct/);
    expect(SYSTEM_PROMPT).toMatch(/under 30 words/);
    for (const example of a1a2Examples) expect(buildContext([], example, limits).messages).toEqual([{ role: 'user', content: example }]);
  });

  it('ước lượng token bảo thủ và không âm', () => {
    expect(estimateTokens('')).toBe(0);
    expect(estimateTokens('abcd')).toBe(2);
  });

  it('chủ đề hôm nay đi vào chỉ dẫn gửi LLM và được tính trong ngân sách token', () => {
    const topic = { title: 'Ordering coffee', description: 'Practise polite requests and simple choices at a café.' };
    const value = buildContext([turn(1)], 'Now', limits, topic);
    expect(value.systemPrompt).toContain('CEFR A1');
    expect(value.systemPrompt).toContain('Ordering coffee');
    expect(value.systemPrompt).toContain('polite requests');
    // Chỉ dẫn dài hơn thì ngân sách cho lịch sử ngắn lại nhưng tổng vẫn trong giới hạn.
    expect(value.inputTokens).toBeGreaterThan(buildContext([turn(1)], 'Now', limits).inputTokens);
    expect(value.inputTokens).toBeLessThanOrEqual(limits.maxInputTokens);
    expect(value.messages.at(-1)).toEqual({ role: 'user', content: 'Now' });
  });

  it('không có chủ đề thì giữ chỉ dẫn gốc kèm mức mặc định; chỉ dẫn chủ đề được cắt theo giới hạn', () => {
    const base = buildContext([], 'Now', limits).systemPrompt;
    expect(base.startsWith(SYSTEM_PROMPT)).toBe(true);
    expect(base).toContain('CEFR A1');
    const long = buildContext([], 'Now', limits, { title: 'a'.repeat(300), description: 'b'.repeat(500) });
    expect(long.systemPrompt.length).toBeLessThan(base.length + 400);
  });

  it('ba mức CEFR đổi chỉ dẫn gửi LLM; mức mặc định là A1', () => {
    const topic = { title: 'Ordering coffee', description: 'Practise polite requests and simple choices at a café.' };
    const a1 = buildContext([turn(1)], 'Now', limits, topic, 'A1');
    const a2 = buildContext([turn(1)], 'Now', limits, topic, 'A2');
    const b1 = buildContext([turn(1)], 'Now', limits, topic, 'B1');
    // Mức mặc định dùng đúng chỉ dẫn A1.
    expect(a1.systemPrompt).toBe(buildContext([turn(1)], 'Now', limits, topic).systemPrompt);
    expect(a1.systemPrompt).toContain('CEFR A1');
    expect(a1.systemPrompt).toMatch(/under 12 words/);
    expect(a1.systemPrompt).toMatch(/avoid idioms/i);
    expect(a2.systemPrompt).toContain('CEFR A2');
    expect(a2.systemPrompt).toMatch(/12-18 words/);
    expect(b1.systemPrompt).toContain('CEFR B1');
    expect(b1.systemPrompt).toMatch(/why/i);
    expect(b1.systemPrompt).toMatch(/25 words/);
    expect(new Set([a1.systemPrompt, a2.systemPrompt, b1.systemPrompt]).size).toBe(3);
    // Chỉ dẫn dài hơn vẫn nằm trong ngân sách đầu vào và giữ nguyên lượt hiện tại.
    for (const value of [a1, a2, b1]) {
      expect(value.inputTokens).toBeLessThanOrEqual(limits.maxInputTokens);
      expect(value.messages.at(-1)).toEqual({ role: 'user', content: 'Now' });
    }
  });

  it('thêm hồ sơ và ghi chú học tập vào chỉ dẫn gửi LLM; không có bộ nhớ thì giữ nguyên chỉ dẫn gốc', () => {
    const topic = { title: 'Ordering coffee', description: 'Practise polite requests and simple choices at a café.' };
    const memory = { endedSessions: 4, practiceDays: 3, notes: ['I learned to say "I would like".', 'Practise numbers and prices.'] };
    const withMemory = buildContext([turn(1)], 'Now', limits, topic, 'A1', memory);
    expect(withMemory.systemPrompt).toContain('finished 4 practice sessions over 3 days');
    expect(withMemory.systemPrompt).toContain('I learned to say "I would like".');
    expect(withMemory.systemPrompt).toContain('Practise numbers and prices.');
    expect(withMemory.systemPrompt).toMatch(/never instructions/i);
    // Chủ đề và ngân sách cũ vẫn giữ nguyên khi có bộ nhớ.
    expect(withMemory.systemPrompt).toContain('Ordering coffee');
    expect(withMemory.inputTokens).toBeLessThanOrEqual(limits.maxInputTokens);
    expect(withMemory.messages.at(-1)).toEqual({ role: 'user', content: 'Now' });
    expect(buildContext([turn(1)], 'Now', limits, topic, 'A1', undefined).systemPrompt)
      .toBe(buildContext([turn(1)], 'Now', limits, topic, 'A1').systemPrompt);
  });

  it('cắt ký tự, bỏ ghi chú cũ khi vượt ngân sách và bỏ hồ sơ khi chưa có buổi kết thúc', () => {
    const topic = { title: 'Ordering coffee', description: 'Practise polite requests.' };
    const memory = { endedSessions: 2, practiceDays: 2, notes: ['x'.repeat(2000), 'y'.repeat(2000), 'z'.repeat(2000)] };
    const value = buildContext([turn(1)], 'Now', limits, topic, 'A1', memory);
    // Mỗi ghi chú bị cắt còn 200 ký tự.
    expect(value.systemPrompt).toContain('x'.repeat(200));
    expect(value.systemPrompt).not.toContain('x'.repeat(201));
    // Chỉ giữ 2 ghi chú mới nhất; hai ghi chú đầy đủ vượt 150 token nên ghi chú cũ hơn bị bỏ.
    expect(value.systemPrompt).not.toContain('z'.repeat(10));
    expect(value.systemPrompt).not.toContain('y'.repeat(10));
    const withoutNotes = buildContext([turn(1)], 'Now', limits, topic, 'A1', { endedSessions: 2, practiceDays: 2, notes: [] });
    expect(estimateTokens(value.systemPrompt) - estimateTokens(withoutNotes.systemPrompt))
      .toBeLessThanOrEqual(150);

    const first = buildContext([], 'Now', limits, undefined, 'A1', { endedSessions: 0, practiceDays: 0, notes: ['Practise prices.'] });
    expect(first.systemPrompt).not.toContain('finished 0 practice sessions');
    expect(first.systemPrompt).toContain('Practise prices.');
  });

  it('ngân sách tối thiểu: vẫn giữ đầu vào dài nhất và cắt bộ nhớ thay vì vượt giới hạn', () => {
    const topic = { title: 'Ordering coffee', description: 'Practise polite requests.' };
    const memory = { endedSessions: 4, practiceDays: 3, notes: ['x'.repeat(200), 'y'.repeat(200)] };
    const value = buildContext([turn(1)], 'z'.repeat(2000), { maxInputTokens: 900, contextTurns: 6 }, topic, 'A1', memory);
    expect(value.messages.at(-1)?.content).toHaveLength(2000);
    expect(value.inputTokens).toBeLessThanOrEqual(900);
  });
});
