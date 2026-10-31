import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { geminiSttProvider } from './gemini-provider.js';
import { SttError } from './provider.js';

const bytes = Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.alloc(16, 1)]);
let dir: string;
let audio: string;
beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), 'chakra-gemini-stt-test-'));
  audio = join(dir, 'sample.audio');
  await writeFile(audio, bytes);
});
afterAll(async () => { await rm(dir, { recursive: true, force: true }); });
const signal = new AbortController().signal;
const config = { apiKey: 'fake-gemini-secret', model: 'gemini-2.5-flash-lite' };
const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status });

describe('nhà cung cấp STT Gemini', () => {
  it('đọc audio từ file tạm, gửi dạng inline và trả bản chép lời đã chuẩn hóa', async () => {
    const fetchMock = vi.fn().mockResolvedValue(json({ candidates: [{ content: { parts: [{ text: '  Hello there.  ' }] } }] }));
    const provider = geminiSttProvider(config, fetchMock);
    await expect(provider.transcribe(audio, 'audio/webm', signal)).resolves.toBe('Hello there.');
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-lite:generateContent');
    expect(url).not.toContain(config.apiKey);
    expect((init as RequestInit).headers).toMatchObject({ 'x-goog-api-key': config.apiKey });
    const body = JSON.parse((init as RequestInit).body as string);
    expect(body.contents[0].parts[1].inlineData).toEqual({ mimeType: 'audio/webm', data: bytes.toString('base64') });
    // Tắt thinking: token suy nghĩ của dòng 2.5 tính vào maxOutputTokens và có thể làm cụt bản chép lời.
    expect(body.generationConfig.thinkingConfig).toEqual({ thinkingBudget: 0 });
    expect(JSON.stringify(body)).not.toContain('fake-gemini-secret');
  });
  it('dùng thinkingLevel cho model 3.5 và bỏ temperature đã ngừng dùng', async () => {
    const fetchMock = vi.fn().mockResolvedValue(json({ candidates: [{ content: { parts: [{ text: 'Hello.' }] } }] }));
    const provider = geminiSttProvider({ apiKey: 'fake-gemini-secret', model: 'gemini-3.5-flash-lite' }, fetchMock);
    await expect(provider.transcribe(audio, 'audio/webm', signal)).resolves.toBe('Hello.');
    const body = JSON.parse((fetchMock.mock.calls[0]![1] as RequestInit).body as string);
    expect(body.generationConfig).toEqual({ maxOutputTokens: 1000, thinkingConfig: { thinkingLevel: 'minimal' } });
    expect(body.generationConfig.temperature).toBeUndefined();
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
  it('phản hồi rỗng là không có lời nói', async () => {
    const provider = geminiSttProvider(config, vi.fn().mockResolvedValue(json({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: '   ' }] } }] })));
    await expect(provider.transcribe(audio, 'audio/webm', signal)).rejects.toMatchObject({ kind: 'empty' });
  });
  it('bị chặn, bị cắt hoặc sai cú pháp là không dùng được', async () => {
    for (const body of [
      { promptFeedback: { blockReason: 'SAFETY' } },
      { candidates: [{ finishReason: 'MAX_TOKENS', content: { parts: [{ text: 'Hello, I would like' }] } }] },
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
