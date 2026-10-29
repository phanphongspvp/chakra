import { describe, expect, it, vi } from 'vitest';
import { geminiTtsProvider } from './gemini-provider.js';
import { TtsError } from './provider.js';

const config = { apiKey: 'fake-gemini-secret', model: 'gemini-3.8-flash-lite-tts', voice: 'Kore' };
const signal = new AbortController().signal;
const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status });
const pcm = Buffer.alloc(64, 3);
const wav = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(40, 1)]);
const audioBody = (data: Buffer, mimeType = 'audio/wav') => ({
  steps: [{ type: 'model_output', content: [{ type: 'text', text: 'ok' }, { type: 'audio', data: data.toString('base64'), mime_type: mimeType }] }],
});

describe('nhà cung cấp TTS Gemini', () => {
  it('gọi Interactions API với văn bản, giọng chọn sẵn và nhận WAV', async () => {
    const fetchMock = vi.fn().mockResolvedValue(json(audioBody(wav)));
    const provider = geminiTtsProvider(config, fetchMock);
    await expect(provider.synthesize('Hello there.', signal)).resolves.toEqual(wav);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('https://generativelanguage.googleapis.com/v1beta/interactions');
    expect(url).not.toContain(config.apiKey);
    expect((init as RequestInit).headers).toMatchObject({ 'x-goog-api-key': config.apiKey });
    const body = JSON.parse((init as RequestInit).body as string);
    expect(body.model).toBe('gemini-3.8-flash-lite-tts');
    expect(body.input[0].content[0].text).toBe('Hello there.');
    expect(body.response_format).toEqual({ type: 'audio' });
    expect(body.generation_config.speech_config).toEqual([{ voice: 'Kore' }]);
    expect(JSON.stringify(body)).not.toContain('fake-gemini-secret');
  });

  it('đọc được khối âm thanh ở output_audio của SDK', async () => {
    const provider = geminiTtsProvider(config, vi.fn().mockResolvedValue(json({ output_audio: { data: wav.toString('base64'), mime_type: 'audio/wav' } })));
    await expect(provider.synthesize('Hi', signal)).resolves.toEqual(wav);
  });

  it('đóng gói PCM thô thành WAV theo tần số trong MIME', async () => {
    const low = geminiTtsProvider(config, vi.fn().mockResolvedValue(json(audioBody(pcm, 'audio/l16;codec=pcm;rate=16000'))));
    const result = await low.synthesize('Hi', signal);
    expect(result.subarray(0, 4).toString('latin1')).toBe('RIFF');
    expect(result.readUInt32LE(24)).toBe(16000);
    expect(result.readUInt32LE(40)).toBe(pcm.length);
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

  it('thiếu âm thanh, dữ liệu rỗng hoặc sai cú pháp là không dùng được', async () => {
    for (const body of [
      { steps: [] },
      { steps: [{ type: 'model_output', content: [{ type: 'text', text: 'no audio' }] }] },
      audioBody(Buffer.alloc(0)),
      { output_audio: { data: '' } },
    ]) {
      const provider = geminiTtsProvider(config, vi.fn().mockResolvedValue(json(body)));
      await expect(provider.synthesize('Hi', signal)).rejects.toMatchObject({ kind: 'invalid' });
    }
    const broken = geminiTtsProvider(config, vi.fn().mockResolvedValue(new Response('not-json', { status: 200 })));
    await expect(broken.synthesize('Hi', signal)).rejects.toMatchObject({ kind: 'invalid' });
  });
});
