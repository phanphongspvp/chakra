import { describe, expect, it } from 'vitest';
import { createLlm, llmConfig } from './llm.js';
import { fakeConversationProvider } from './provider.js';

describe('cấu hình LLM', () => {
  it('mặc định dùng nhà cung cấp giả lập và các giới hạn đã thống nhất', () => {
    const config = llmConfig({});
    expect(config).toMatchObject({
      provider: 'fake', model: 'gemini-3.5-flash-lite', timeoutMs: 15000, maxInputTokens: 1500, maxOutputTokens: 150,
      translationMaxOutputTokens: 900,
      contextTurns: 6, userDailyRequests: 40, globalDailyRequests: 200, userDailyTokens: 66000, globalDailyTokens: 330000,
    });
    expect(createLlm({}).provider).toBe(fakeConversationProvider);
  });

  it('đọc giá trị từ biến môi trường và từ chối giá trị sai', () => {
    expect(llmConfig({ LLM_TIMEOUT_MS: '5000', LLM_USER_DAILY_REQUESTS: '3' })).toMatchObject({ timeoutMs: 5000, userDailyRequests: 3 });
    expect(llmConfig({ LLM_TRANSLATION_MAX_OUTPUT_TOKENS: '1200' }).translationMaxOutputTokens).toBe(1200);
    for (const env of [{ LLM_PROVIDER: 'openai' }, { LLM_TIMEOUT_MS: 'abc' }, { LLM_MAX_INPUT_TOKENS: '100' },
      { LLM_CONTEXT_TURNS: '-1' }, { LLM_MODEL: 'a/../b' }, { LLM_TRANSLATION_MAX_OUTPUT_TOKENS: '2001' }]) {
      expect(() => llmConfig(env)).toThrow();
    }
  });

  it('gemini bắt buộc có khóa và thông báo lỗi không chứa khóa', () => {
    expect(() => llmConfig({ LLM_PROVIDER: 'gemini' })).toThrow(/GEMINI_API_KEY/);
    const secret = 'fake-key-must-not-leak';
    try { llmConfig({ LLM_PROVIDER: 'gemini', GEMINI_API_KEY: secret, LLM_TIMEOUT_MS: 'bad' }); } catch (error) {
      expect((error as Error).message).not.toContain(secret);
    }
    expect(createLlm({ LLM_PROVIDER: 'gemini', GEMINI_API_KEY: secret }).provider).not.toBe(fakeConversationProvider);
  });
});
