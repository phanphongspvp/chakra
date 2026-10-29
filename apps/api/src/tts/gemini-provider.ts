import { TtsError, type TtsProvider } from './provider.js';
import { pcmFormat, pcmToWav } from './wav.js';

const endpoint = 'https://generativelanguage.googleapis.com/v1beta/models';

// Chỉ dẫn giữ nguyên câu trả lời của AI: TTS chỉ đọc, không được thêm bớt nội dung học tập.
export const TTS_PROMPT = 'Read the following English text aloud exactly as written, clearly and warmly, with no added words.';

type GeminiBody = {
  candidates?: { finishReason?: unknown; content?: { parts?: { inlineData?: { mimeType?: unknown; data?: unknown } }[] } }[];
  promptFeedback?: { blockReason?: unknown };
};

// Khóa chỉ đi qua header; không đưa vào URL, lỗi hoặc log. Mọi lỗi ném ra đều cố ý không chứa nội dung phản hồi.
export function geminiTtsProvider(config: { apiKey: string; model: string; voice: string }, fetchImpl: typeof fetch = fetch): TtsProvider {
  return {
    async synthesize(text, signal) {
      const response = await fetchImpl(`${endpoint}/${config.model}:generateContent`, {
        method: 'POST',
        signal,
        headers: { 'content-type': 'application/json', 'x-goog-api-key': config.apiKey },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: `${TTS_PROMPT}\n\n${text}` }] }],
          generationConfig: {
            responseModalities: ['AUDIO'],
            speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: config.voice } } },
          },
        }),
      });
      // 4xx: bị từ chối trước khi tạo âm thanh. 5xx/khác: không biết đã xử lý hay chưa → lỗi thường (chưa xác định).
      if (response.status >= 400 && response.status < 500) throw new TtsError('rejected', response.status);
      if (!response.ok) throw new Error('Nhà cung cấp trả mã trạng thái không mong đợi.');
      // Đọc thân trước: lỗi mạng ở đây là "chưa xác định"; chỉ lỗi cú pháp mới là phản hồi không hợp lệ.
      const raw = await response.text();
      let body: GeminiBody;
      try {
        body = (JSON.parse(raw) ?? {}) as GeminiBody;
      } catch {
        throw new TtsError('invalid');
      }
      const candidate = body.candidates?.[0];
      if (body.promptFeedback?.blockReason !== undefined || !candidate ||
          (candidate.finishReason !== undefined && candidate.finishReason !== 'STOP')) throw new TtsError('invalid');
      const part = candidate.content?.parts?.find((item) => typeof item.inlineData?.data === 'string');
      const data = part?.inlineData?.data;
      if (typeof data !== 'string' || data.length === 0) throw new TtsError('invalid');
      const audio = Buffer.from(data, 'base64');
      if (audio.length === 0) throw new TtsError('invalid');
      // Model có thể trả WAV/MP3 hoàn chỉnh; chỉ PCM thô mới cần thêm header.
      const mimeType = typeof part?.inlineData?.mimeType === 'string' ? part.inlineData.mimeType : undefined;
      if (mimeType?.startsWith('audio/wav') || mimeType?.startsWith('audio/x-wav')) return audio;
      return pcmToWav(audio, pcmFormat(mimeType).sampleRate);
    },
  };
}
