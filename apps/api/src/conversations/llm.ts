import { geminiProvider } from './gemini-provider.js';
import { fakeConversationProvider, type ConversationProvider } from './provider.js';

function integer(env: NodeJS.ProcessEnv, name: string, fallback: number, min: number, max: number) {
  const value = env[name] === undefined || env[name] === '' ? fallback : Number(env[name]);
  if (!Number.isInteger(value) || value < min || value > max) throw new Error(`${name} phải là số nguyên từ ${min} đến ${max}.`);
  return value;
}

// Giá trị mặc định là đề xuất đã thống nhất cho CHAKRA-16 (xem ADR-005); đổi bằng biến môi trường.
export function llmConfig(env: NodeJS.ProcessEnv = process.env) {
  const provider = env.LLM_PROVIDER || 'fake';
  if (provider !== 'fake' && provider !== 'gemini') throw new Error('LLM_PROVIDER phải là fake hoặc gemini.');
  // Dòng 2.5 chỉ mở cho project đã dùng trước đó; project mới dùng 3.5 Flash-Lite.
  const model = env.LLM_MODEL || 'gemini-3.5-flash-lite';
  if (!/^[a-z0-9][a-z0-9.-]{0,63}$/.test(model)) throw new Error('LLM_MODEL không hợp lệ.');
  const apiKey = env.GEMINI_API_KEY ?? '';
  if (provider === 'gemini' && !apiKey) throw new Error('Thiếu GEMINI_API_KEY khi LLM_PROVIDER=gemini.');
  return {
    provider, model, apiKey,
    timeoutMs: integer(env, 'LLM_TIMEOUT_MS', 15000, 100, 60000),
    // Tối thiểu 900 để một lượt dài nhất (2000 ký tự) cộng chỉ dẫn luôn vừa ngân sách.
    maxInputTokens: integer(env, 'LLM_MAX_INPUT_TOKENS', 1500, 900, 8000),
    maxOutputTokens: integer(env, 'LLM_MAX_OUTPUT_TOKENS', 150, 16, 1000),
    // Bản dịch dài hơn câu trả lời hội thoại; cắt non sẽ làm bản dịch thiếu ý nên có ngân sách riêng (CHAKRA-119).
    translationMaxOutputTokens: integer(env, 'LLM_TRANSLATION_MAX_OUTPUT_TOKENS', 900, 16, 2000),
    contextTurns: integer(env, 'LLM_CONTEXT_TURNS', 6, 0, 20),
    userDailyRequests: integer(env, 'LLM_USER_DAILY_REQUESTS', 40, 1, 100000),
    globalDailyRequests: integer(env, 'LLM_GLOBAL_DAILY_REQUESTS', 200, 1, 1000000),
    userDailyTokens: integer(env, 'LLM_USER_DAILY_TOKENS', 66000, 1, 100000000),
    globalDailyTokens: integer(env, 'LLM_GLOBAL_DAILY_TOKENS', 330000, 1, 1000000000),
  };
}
export type LlmConfig = ReturnType<typeof llmConfig>;
export type Llm = { provider: ConversationProvider; config: LlmConfig };

export function createLlm(env: NodeJS.ProcessEnv = process.env): Llm {
  const config = llmConfig(env);
  return { config, provider: config.provider === 'gemini' ? geminiProvider(config) : fakeConversationProvider };
}
