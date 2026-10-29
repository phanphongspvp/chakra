function integer(env: NodeJS.ProcessEnv, name: string, fallback: number, min: number, max: number) {
  const value = env[name] === undefined || env[name] === '' ? fallback : Number(env[name]);
  if (!Number.isInteger(value) || value < min || value > max) throw new Error(`${name} phải là số nguyên từ ${min} đến ${max}.`);
  return value;
}

// Giá trị mặc định đã thống nhất cho CHAKRA-18 (xem ADR-007); đổi bằng biến môi trường.
export function ttsConfig(env: NodeJS.ProcessEnv = process.env) {
  const provider = env.TTS_PROVIDER || 'fake';
  if (provider !== 'fake' && provider !== 'gemini') throw new Error('TTS_PROVIDER phải là fake hoặc gemini.');
  // Gemini 3.8 TTS là dòng model TTS hiện hành; Flash-Lite phù hợp đọc câu trả lời ngắn, chi phí thấp hơn.
  // Chất lượng giọng đọc vẫn cần kiểm tra riêng bằng khóa thật.
  const model = env.TTS_MODEL || 'gemini-3.8-flash-lite-tts';
  if (!/^[a-z0-9][a-z0-9.-]{0,63}$/.test(model)) throw new Error('TTS_MODEL không hợp lệ.');
  const voice = env.TTS_VOICE || 'Kore';
  if (!/^[A-Za-z][A-Za-z0-9]{0,31}$/.test(voice)) throw new Error('TTS_VOICE không hợp lệ.');
  const apiKey = env.GEMINI_API_KEY ?? '';
  if (provider === 'gemini' && !apiKey) throw new Error('Thiếu GEMINI_API_KEY khi TTS_PROVIDER=gemini.');
  return {
    provider, model, voice, apiKey,
    timeoutMs: integer(env, 'TTS_TIMEOUT_MS', 20000, 100, 60000),
    // Câu trả lời của LLM thường dưới 30 từ; giới hạn ký tự chặn chi phí nếu câu trả lời dài bất thường.
    maxChars: integer(env, 'TTS_MAX_CHARS', 400, 50, 2000),
    retentionHours: integer(env, 'TTS_RETENTION_HOURS', 24, 1, 168),
    userDailyRequests: integer(env, 'TTS_USER_DAILY_REQUESTS', 40, 1, 100000),
    globalDailyRequests: integer(env, 'TTS_GLOBAL_DAILY_REQUESTS', 200, 1, 1000000),
  };
}
export type TtsConfig = ReturnType<typeof ttsConfig>;
