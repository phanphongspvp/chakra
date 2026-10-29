import { describe, expect, it, vi } from 'vitest';
import { geminiTtsProvider, TTS_PROMPT } from './gemini-provider.js';
import { TtsError } from './provider.js';

const config = { apiKey: 'fake-gemini-secret', model: 'gemini-2.5-flash-preview-tts', voice: 'Kore' };
const signal = new AbortController().signal;
const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status });
const pcm = Buffer.alloc(64, 3);

describe('nhà cung cấp TTS Gemini', () => {
  it('gửi văn bản, giọng chọn sẵn và đóng gói PCM thành WAV', async () => {
    const fetchMock = vi.fn().mockResolvedValue(json({
      candidates: [{ finishReason: 'STOP', content: { parts: [{ inlineData: { mimeType: 'audio/L16;codec=pcm;rate=24000', data: pcm.toString('base64') } }] } }],
    }));
    const provider = geminiTtsProvider(config, fetchMock);
    const wav = await provider.synthesize('Hello there.', signal);
    expect(wav.subarray(0, 4).toString('latin1')).toBe('RIFF');
    expect(wav.readUInt32LE(24)).toBe(24000);
    expect(wav.readUInt32LE(40)).toBe(pcm.length);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-preview-tts:generateContent');
    expect(url).not.toContain(config.apiKey);
    expect((init as RequestInit).headers).toMatchObject({ 'x-goog-api-key': config.apiKey });
    const body = JSON.parse((init as RequestInit).body as string);
    expect(body.generationConfig.responseModalities).toEqual(['AUDIO']);
    expect(body.generationConfig.speechConfig.voiceConfig.prebuiltVoiceConfig).toEqual({ voiceName: 'Kore' });
    expect(body.contents[0].parts[0].text).toContain('Hello there.');
    expect(body.contents[0].parts[0].text).toContain(TTS_PROMPT);
    expect(JSON.stringify(body)).not.toContain('fake-gemini-secret');
  });

  it('dùng đúng tần số mẫu trong MIME và không bọc lại WAV hoàn chỉnh', async () => {
    const low = geminiTtsProvider(config, vi.fn().mockResolvedValue(json({
      candidates: [{ content: { parts: [{ inlineData: { mimeType: 'audio/L16;codec=pcm;rate=16000', data: pcm.toString('base64') } }] } }],
    })));
    expect((await low.synthesize('Hi', signal)).readUInt32LE(24)).toBe(16000);

    const wavBody = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(40)]);
    const passthrough = geminiTtsProvider(config, vi.fn().mockResolvedValue(json({
      candidates: [{ content: { parts: [{ inlineData: { mimeType: 'audio/wav', data: wavBody.toString('base64') } }] } }],
    })));
    expect(await passthrough.synthesize('Hi', signal)).toEqual(wavBody);
  });

  it('4xx là bị từ chối rõ ràng, 5xx là chưa xác định', async () => {
    const rejected = geminiTtsProvider(config, vi.fn().mockResolvedValue(json({ error: 'secret-provider-body' }, 429)));
    await expect(rejected.synthesize('Hi', signal)).rejects.toMatchObject({ kind: 'rejected', status: 429 });
    const unknown = geminiTtsProvider(config, vi.fn().mockResolvedValue(json({ error: 'secret-provider-body' }, 503)));
    const error = await unknown.synthesize('Hi', signal).catch((value: unknown) => value);
    expect(error).toBeInstanceOf(Error);
    expect(error).not.toBeInstanceOf(TtsError);
    expect((error as Error).message).not.toContain('secret-provider-body');
    expect((error as Error).message).not.toContain('fake-gemini-secret');
  });

  it('bị chặn, bị cắt, thiếu âm thanh hoặc sai cú pháp là không dùng được', async () => {
    for (const body of [
      { promptFeedback: { blockReason: 'SAFETY' } },
      { candidates: [{ finishReason: 'MAX_TOKENS', content: { parts: [] } }] },
      { candidates: [{ finishReason: 'STOP', content: { parts: [{ text: 'no audio' }] } }] },
      { candidates: [{ finishReason: 'STOP', content: { parts: [{ inlineData: { mimeType: 'audio/L16', data: '' } }] } }] },
      { candidates: [] },
    ]) {
      const provider = geminiTtsProvider(config, vi.fn().mockResolvedValue(json(body)));
      await expect(provider.synthesize('Hi', signal)).rejects.toMatchObject({ kind: 'invalid' });
    }
    const broken = geminiTtsProvider(config, vi.fn().mockResolvedValue(new Response('not-json', { status: 200 })));
    await expect(broken.synthesize('Hi', signal)).rejects.toMatchObject({ kind: 'invalid' });
  });
});
