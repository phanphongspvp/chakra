import { describe, expect, it } from 'vitest';
import { sttConfig } from './config.js';

describe('cấu hình STT', () => {
  it('mặc định dùng bản giả lập, không cần khóa', () => {
    const config = sttConfig({});
    expect(config).toMatchObject({
      provider: 'fake', model: 'gemini-3.5-flash-lite', timeoutMs: 20000,
      maxBytes: 5 * 1024 * 1024, maxSeconds: 120, userDailyRequests: 40, globalDailyRequests: 200,
    });
  });
  it('bắt buộc GEMINI_API_KEY khi chọn Gemini và không đưa khóa vào thông báo', () => {
    expect(() => sttConfig({ STT_PROVIDER: 'gemini' })).toThrow('Thiếu GEMINI_API_KEY');
    expect(sttConfig({ STT_PROVIDER: 'gemini', GEMINI_API_KEY: 'fake-key' }).model).toBe('gemini-3.5-flash-lite');
    expect(sttConfig({ STT_PROVIDER: 'gemini', GEMINI_API_KEY: 'fake-key', STT_MODEL: 'gemini-3.5-flash-lite' }).model).toBe('gemini-3.5-flash-lite');
  });
  it('từ chối giá trị sai', () => {
    for (const env of [
      { STT_PROVIDER: 'other' },
      { STT_MODEL: 'has space' },
      { STT_TIMEOUT_MS: '0' },
      { STT_MAX_BYTES: '999999999' },
      { STT_MAX_SECONDS: '0' },
      { STT_USER_DAILY_REQUESTS: '-1' },
    ]) expect(() => sttConfig(env)).toThrow();
  });
});
