import { describe, expect, it } from 'vitest';
import { FEEDBACK_SYSTEM_PROMPT, buildFeedbackContext, parseFeedback } from './feedback.js';
import { fakeConversationProvider } from './provider.js';

const text = '{"priority":"Dùng thì quá khứ","explanation":"Hành động đã xong cần thì quá khứ.","example":"I went home."}';

describe('góp ý cuối buổi', () => {
  it('đọc JSON thuần và JSON bọc trong code fence', () => {
    expect(parseFeedback(text)?.example).toBe('I went home.');
    expect(parseFeedback('```json\n' + text + '\n```')?.priority).toBe('Dùng thì quá khứ');
    expect(parseFeedback('Kết quả:\n' + text + '\nHết.')?.explanation).toContain('quá khứ');
  });

  it('từ chối JSON thiếu trường, sai kiểu, quá dài hoặc có trường lạ', () => {
    expect(parseFeedback('not json')).toBeUndefined();
    expect(parseFeedback('{"priority":"x"}')).toBeUndefined();
    expect(parseFeedback('{"priority":"x","explanation":"y","example":"z","score":10}')).toBeUndefined();
    expect(parseFeedback(JSON.stringify({ priority: 'x'.repeat(201), explanation: 'y', example: 'z' }))).toBeUndefined();
    expect(parseFeedback('{"priority":"x","explanation":"y","example":"z","status":"done"}')).toBeUndefined();
  });

  it('dựng ngữ cảnh có chủ đề, giới hạn số lượt và không cắt giữa cặp hỏi đáp', () => {
    const turns = [
      { input: 'Old question', answer: 'Old answer' },
      { input: 'New question', answer: 'New answer' },
      { input: 'Last question', answer: 'Last answer' },
    ];
    const context = buildFeedbackContext(turns, { maxInputTokens: 900, contextTurns: 2 }, {
      title: 'Ordering coffee', description: 'Practise polite requests.',
    });
    const content = context.messages[0]!.content;
    expect(context.systemPrompt).toContain(FEEDBACK_SYSTEM_PROMPT);
    expect(context.systemPrompt).toContain('Ordering coffee');
    expect(content).toContain('New question');
    expect(content).not.toContain('Old question');
    expect(content).toContain('Last answer');
    expect(context.inputTokens).toBeLessThanOrEqual(900);
  });

  it('ngân sách quá nhỏ thì không thêm lượt nào thay vì cắt nửa cặp', () => {
    const context = buildFeedbackContext([{ input: 'A'.repeat(500), answer: 'B'.repeat(500) }], {
      maxInputTokens: 30, contextTurns: 6,
    });
    expect(context.messages[0]!.content).toBe('Review this practice session.');
  });

  it('provider giả lập trả JSON góp ý hợp lệ cho luồng chạy trên máy', async () => {
    const reply = await fakeConversationProvider.reply(
      [{ role: 'user', content: 'Learner: I go to school yesterday.' }],
      new AbortController().signal,
      `${FEEDBACK_SYSTEM_PROMPT}\nTopic: "Morning routines".`,
    );
    expect(parseFeedback(reply.text)).toMatchObject({ priority: expect.any(String), explanation: expect.any(String), example: expect.any(String) });
  });
});
