import { describe, expect, it } from 'vitest';
import { ttsConfig } from './config.js';

describe('cấu hình TTS', () => {
  it('mặc định dùng bản giả lập, không cần khóa', () => {
    const config = ttsConfig({});
    expect(config).toMatchObject({
      provider: 'fake', model: 'gemini-2.5-flash-preview-tts', voice: 'Kore', timeoutMs: 20000,
      maxChars: 400, retentionHours: 24, userDailyRequests: 40, globalDailyRequests: 200,
    });
  });
  it('bắt buộc GEMINI_API_KEY khi chọn Gemini và không đưa khóa vào thông báo', () => {
    expect(() => ttsConfig({ TTS_PROVIDER: 'gemini' })).toThrow('Thiếu GEMINI_API_KEY');
    const config = ttsConfig({ TTS_PROVIDER: 'gemini', GEMINI_API_KEY: 'fake-key', TTS_VOICE: 'Puck' });
    expect(config.voice).toBe('Puck');
  });
  it('từ chối giá trị sai', () => {
    for (const env of [
      { TTS_PROVIDER: 'other' },
      { TTS_MODEL: 'has space' },
      { TTS_VOICE: 'bad voice' },
      { TTS_TIMEOUT_MS: '0' },
      { TTS_MAX_CHARS: '10' },
      { TTS_RETENTION_HOURS: '0' },
      { TTS_USER_DAILY_REQUESTS: '-1' },
    ]) expect(() => ttsConfig(env)).toThrow();
  });
});
