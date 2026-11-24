import { describe, expect, it, vi } from 'vitest';
import { geminiProvider } from './gemini-provider.js';
import { SYSTEM_PROMPT } from './context.js';
import { ProviderError } from './provider.js';

const secret = 'fake-gemini-key-must-not-leak';
const config = { apiKey: secret, model: 'gemini-2.5-flash-lite', maxOutputTokens: 150, translationMaxOutputTokens: 900 };
const messages = [{ role: 'user' as const, content: 'Hi' }, { role: 'assistant' as const, content: 'Hello!' }, { role: 'user' as const, content: 'I like cats.' }];
const ok = (body: unknown, status = 200) => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status });
const provider = (response: () => Response | Promise<Response>) => {
  const fetchImpl = vi.fn(async () => response());
  return { fetchImpl, adapter: geminiProvider(config, fetchImpl as unknown as typeof fetch) };
};
const signal = () => new AbortController().signal;

describe('adapter Gemini (fetch giả, không gọi mạng)', () => {
  it('gửi khóa chỉ qua header, ánh xạ vai trò và giới hạn đầu ra', async () => {
    const { fetchImpl, adapter } = provider(() => ok({ candidates: [{ content: { parts: [{ text: ' Nice! ' }] } }], usageMetadata: { totalTokenCount: 42 } }));
    await expect(adapter.reply(messages, signal(), SYSTEM_PROMPT)).resolves.toEqual({ text: 'Nice!', tokens: 42 });
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-lite:generateContent');
    expect(url).not.toContain(secret);
    expect((init.headers as Record<string, string>)['x-goog-api-key']).toBe(secret);
    const body = JSON.parse(init.body as string);
    expect(body.contents.map((item: { role: string }) => item.role)).toEqual(['user', 'model', 'user']);
    expect(body.generationConfig.maxOutputTokens).toBe(150);
    expect(body.systemInstruction.parts[0].text).toContain('friendly English conversation partner');
    expect(init.body).not.toContain(secret);
  });

  it('gửi nguyên chỉ dẫn hệ thống kèm chủ đề do service cung cấp', async () => {
    const { fetchImpl, adapter } = provider(() => ok({ candidates: [{ content: { parts: [{ text: 'Hi' }] } }] }));
    const prompt = `${SYSTEM_PROMPT} Today's practice topic is "Ordering coffee". Practise polite requests.`;
    await adapter.reply(messages, signal(), prompt);
    const body = JSON.parse((fetchImpl.mock.calls[0] as unknown as [string, RequestInit])[1].body as string);
    expect(body.systemInstruction.parts[0].text).toBe(prompt);
  });

  it('bỏ temperature và dùng thinkingLevel cho model 3.5', async () => {    const config35 = { apiKey: secret, model: 'gemini-3.5-flash-lite', maxOutputTokens: 150, translationMaxOutputTokens: 900 };
    const fetchImpl = vi.fn(async () => ok({ candidates: [{ content: { parts: [{ text: 'Hi' }] } }] }));
    const adapter = geminiProvider(config35, fetchImpl as unknown as typeof fetch);
    await expect(adapter.reply(messages, signal(), SYSTEM_PROMPT)).resolves.toEqual({ text: 'Hi' });
    const body = JSON.parse((fetchImpl.mock.calls[0] as unknown as [string, RequestInit])[1].body as string);
    expect(body.generationConfig).toEqual({ maxOutputTokens: 150, thinkingConfig: { thinkingLevel: 'minimal' } });
    expect(body.generationConfig.temperature).toBeUndefined();
  });

  it('bỏ phần "thought" và thiếu usage thì không có tokens', async () => {
    const { adapter } = provider(() => ok({ candidates: [{ content: { parts: [{ text: 'hidden', thought: true }, { text: 'Visible' }] } }] }));
    await expect(adapter.reply(messages, signal(), SYSTEM_PROMPT)).resolves.toEqual({ text: 'Visible' });
  });

  it('4xx là rejected; 5xx và lỗi mạng là lỗi chưa xác định, không lộ khóa/nội dung', async () => {
    await expect(provider(() => ok({ error: { message: secret } }, 429)).adapter.reply(messages, signal(), SYSTEM_PROMPT)).rejects.toMatchObject({ kind: 'rejected' });
    for (const adapter of [provider(() => ok('x', 503)).adapter, provider(() => { throw new TypeError(`network ${secret}`); }).adapter]) {
      const error = await adapter.reply(messages, signal(), SYSTEM_PROMPT).catch((value: unknown) => value);
      expect(error).toBeInstanceOf(Error);
      expect(error).not.toBeInstanceOf(ProviderError);
    }
    const server = await provider(() => ok({ error: secret }, 503)).adapter.reply(messages, signal(), SYSTEM_PROMPT).catch((value: Error) => value);
    expect((server as Error).message).not.toContain(secret);
  });

  it('phản hồi sai định dạng hoặc không có văn bản là invalid', async () => {
    for (const body of ['not json', 'null', {}, { candidates: [] }, { candidates: [{ content: { parts: [{ text: '  ' }] } }] }, { candidates: [{ finishReason: 'SAFETY' }] }]) {
      await expect(provider(() => ok(body)).adapter.reply(messages, signal(), SYSTEM_PROMPT)).rejects.toMatchObject({ kind: 'invalid' });
    }
  });

  it('dịch câu AI sang tiếng Việt bằng ngân sách đầu ra riêng, bỏ phần thought', async () => {
    const { fetchImpl } = provider(() => ok({
      candidates: [{ content: { parts: [{ text: 'hidden', thought: true }, { text: ' Xin chào! ' }] } }],
      usageMetadata: { totalTokenCount: 21 },
    }));
    const adapter = geminiProvider(
      { apiKey: secret, model: 'gemini-3.5-flash-lite', maxOutputTokens: 150, translationMaxOutputTokens: 900 },
      fetchImpl as unknown as typeof fetch,
    );
    await expect(adapter.translate('Hello!', signal())).resolves.toEqual({ text: 'Xin chào!', tokens: 21 });
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent');
    expect(init.body).not.toContain(secret);
    const body = JSON.parse(init.body as string);
    expect(body.systemInstruction.parts[0].text).toMatch(/tiếng Việt/);
    expect(body.contents).toEqual([{ role: 'user', parts: [{ text: 'Hello!' }] }]);
    expect(body.generationConfig).toEqual({ maxOutputTokens: 900, thinkingConfig: { thinkingLevel: 'minimal' } });
  });

  it('dịch bằng temperature 0 cho model 2.5 để bám sát nghĩa', async () => {
    const { fetchImpl, adapter } = provider(() => ok({ candidates: [{ content: { parts: [{ text: 'Xin chào!' }] } }] }));
    await adapter.translate('Hello!', signal());
    const body = JSON.parse((fetchImpl.mock.calls[0] as unknown as [string, RequestInit])[1].body as string);
    expect(body.generationConfig).toEqual({ maxOutputTokens: 900, temperature: 0 });
  });

  it('chuyển tín hiệu hủy cho fetch', async () => {
    const { fetchImpl, adapter } = provider(() => ok({ candidates: [{ content: { parts: [{ text: 'ok' }] } }] }));
    const value = signal();
    await adapter.reply(messages, value, SYSTEM_PROMPT);
    expect((fetchImpl.mock.calls[0] as unknown as [string, RequestInit])[1].signal).toBe(value);
  });
});
