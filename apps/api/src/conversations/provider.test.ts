import { describe, expect, it } from 'vitest';
import { fakeConversationProvider } from './provider.js';

describe('nhà cung cấp giả lập (không gọi mạng)', () => {
  it('dịch câu AI thành chuỗi tiếng Việt ổn định, không gọi nhà cung cấp thật', async () => {
    const result = await fakeConversationProvider.translate('Hello! How are you?', new AbortController().signal);
    expect(result.text).toBe('Bản dịch: Hello! How are you?');
    expect(result.tokens).toBeGreaterThan(0);
  });

  it('không dịch khi yêu cầu đã bị hủy', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(fakeConversationProvider.translate('Hello!', controller.signal)).rejects.toThrow();
  });
});
