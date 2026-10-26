import { describe, expect, it, vi } from 'vitest';
import { geminiSttProvider } from './gemini-provider.js';
import { SttError } from './provider.js';

const audio = Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.alloc(16, 1)]);
const signal = new AbortController().signal;
const config = { apiKey: 'fake-gemini-secret', model: 'gemini-2.5-flash-lite' };
const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status });

describe('nhà cung cấp STT Gemini', () => {
  it('gửi audio dạng inline và trả bản chép lời đã chuẩn hóa', async () => {
    const fetchMock = vi.fn().mockResolvedValue(json({ candidates: [{ content: { parts: [{ text: '  Hello there.  ' }] } }] }));
    const provider = geminiSttProvider(config, fetchMock);
    await expect(provider.transcribe(audio, 'audio/webm', signal)).resolves.toBe('Hello there.');
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-lite:generateContent');
    expect(url).not.toContain(config.apiKey);
    expect((init as RequestInit).headers).toMatchObject({ 'x-goog-api-key': config.apiKey });
    const body = JSON.parse((init as RequestInit).body as string);
    expect(body.contents[0].parts[1].inlineData).toEqual({ mimeType: 'audio/webm', data: audio.toString('base64') });
    expect(JSON.stringify(body)).not.toContain('fake-gemini-secret');
  });
  it('4xx là bị từ chối rõ ràng, 5xx là chưa xác định', async () => {
    const rejected = geminiSttProvider(config, vi.fn().mockResolvedValue(json({ error: 'secret-provider-body' }, 400)));
    await expect(rejected.transcribe(audio, 'audio/webm', signal)).rejects.toMatchObject({ kind: 'rejected', status: 400 });
    const unknown = geminiSttProvider(config, vi.fn().mockResolvedValue(json({ error: 'secret-provider-body' }, 503)));
    const error = await unknown.transcribe(audio, 'audio/webm', signal).catch((value: unknown) => value);
    expect(error).toBeInstanceOf(Error);
    expect(error).not.toBeInstanceOf(SttError);
    expect((error as Error).message).not.toContain('secret-provider-body');
  });
  it('phản hồi rỗng, bị chặn hoặc sai cú pháp là không dùng được', async () => {
    for (const body of [
      { candidates: [{ content: { parts: [{ text: '   ' }] } }] },
      { promptFeedback: { blockReason: 'SAFETY' } },
      { candidates: [] },
    ]) {
      const provider = geminiSttProvider(config, vi.fn().mockResolvedValue(json(body)));
      await expect(provider.transcribe(audio, 'audio/webm', signal)).rejects.toMatchObject({ kind: 'invalid' });
    }
    const broken = geminiSttProvider(config, vi.fn().mockResolvedValue(new Response('not-json', { status: 200 })));
    await expect(broken.transcribe(audio, 'audio/webm', signal)).rejects.toMatchObject({ kind: 'invalid' });
  });
  it('không ghi khóa hay nội dung phản hồi vào thông báo lỗi', async () => {
    const provider = geminiSttProvider(config, vi.fn().mockResolvedValue(json({ error: 'secret-provider-body' }, 400)));
    const error = await provider.transcribe(audio, 'audio/webm', signal).catch((value: unknown) => value);
    expect((error as Error).message).not.toContain('secret-provider-body');
    expect((error as Error).message).not.toContain('fake-gemini-secret');
  });
});
