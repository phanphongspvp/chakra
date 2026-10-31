function integer(env: NodeJS.ProcessEnv, name: string, fallback: number, min: number, max: number) {
  const value = env[name] === undefined || env[name] === '' ? fallback : Number(env[name]);
  if (!Number.isInteger(value) || value < min || value > max) throw new Error(`${name} phải là số nguyên từ ${min} đến ${max}.`);
  return value;
}

// Giá trị mặc định đã thống nhất cho CHAKRA-17 (xem ADR-006); đổi bằng biến môi trường.
export function sttConfig(env: NodeJS.ProcessEnv = process.env) {
  const provider = env.STT_PROVIDER || 'fake';
  if (provider !== 'fake' && provider !== 'gemini') throw new Error('STT_PROVIDER phải là fake hoặc gemini.');
  // Giữ cùng họ model với LLM để dùng chung một khóa; dòng 2.5 chỉ mở cho project đã dùng trước đó.
  const model = env.STT_MODEL || 'gemini-3.5-flash-lite';
  if (!/^[a-z0-9][a-z0-9.-]{0,63}$/.test(model)) throw new Error('STT_MODEL không hợp lệ.');
  const apiKey = env.GEMINI_API_KEY ?? '';
  if (provider === 'gemini' && !apiKey) throw new Error('Thiếu GEMINI_API_KEY khi STT_PROVIDER=gemini.');
  return {
    provider, model, apiKey,
    timeoutMs: integer(env, 'STT_TIMEOUT_MS', 20000, 100, 60000),
    // Giới hạn theo byte; không đọc được thời lượng đáng tin từ file nên UI tự dừng ở STT_MAX_SECONDS.
    maxBytes: integer(env, 'STT_MAX_BYTES', 5 * 1024 * 1024, 1024, 10 * 1024 * 1024),
    maxSeconds: integer(env, 'STT_MAX_SECONDS', 120, 1, 600),
    userDailyRequests: integer(env, 'STT_USER_DAILY_REQUESTS', 40, 1, 100000),
    globalDailyRequests: integer(env, 'STT_GLOBAL_DAILY_REQUESTS', 200, 1, 1000000),
  };
}
export type SttConfig = ReturnType<typeof sttConfig>;
