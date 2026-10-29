import { TtsError, type TtsProvider } from './provider.js';
import { pcmFormat, pcmToWav } from './wav.js';

// Gemini 3.8 TTS dùng Interactions API; model cũ (2.5/3.1) dùng generateContent nên adapter này không hỗ trợ.
const endpoint = 'https://generativelanguage.googleapis.com/v1beta/interactions';

type ContentBlock = { type?: unknown; data?: unknown; mime_type?: unknown };
type InteractionStep = { type?: unknown; content?: unknown };
type InteractionBody = { steps?: unknown; output_audio?: unknown; error?: unknown };

// Khóa chỉ đi qua header; không đưa vào URL, lỗi hoặc log. Mọi lỗi ném ra đều cố ý không chứa nội dung phản hồi.
export function geminiTtsProvider(config: { apiKey: string; model: string; voice: string }, fetchImpl: typeof fetch = fetch): TtsProvider {
  return {
    async synthesize(text, signal) {
      const response = await fetchImpl(endpoint, {
        method: 'POST',
        signal,
        headers: { 'content-type': 'application/json', 'x-goog-api-key': config.apiKey },
        body: JSON.stringify({
          model: config.model,
          // Văn bản được đọc nguyên văn; không thêm stage direction để không đọc sai nội dung học tập.
          input: [{ type: 'user_input', content: [{ type: 'text', text }] }],
          // Yêu cầu không stream: phản hồi một lần, mặc định là WAV hoàn chỉnh (24 kHz, mono, 16 bit).
          response_format: { type: 'audio' },
          generation_config: { speech_config: [{ voice: config.voice }] },
        }),
      });
      // 4xx: bị từ chối trước khi tạo âm thanh. 5xx/khác: không biết đã xử lý hay chưa → lỗi thường (chưa xác định).
      if (response.status >= 400 && response.status < 500) throw new TtsError('rejected', response.status);
      if (!response.ok) throw new Error('Nhà cung cấp trả mã trạng thái không mong đợi.');
      // Đọc thân trước: lỗi mạng ở đây là "chưa xác định"; chỉ lỗi cú pháp mới là phản hồi không hợp lệ.
      const raw = await response.text();
      let body: InteractionBody;
      try {
        body = (JSON.parse(raw) ?? {}) as InteractionBody;
      } catch {
        throw new TtsError('invalid');
      }
      const audio = findAudio(body);
      if (!audio) throw new TtsError('invalid');
      if (audio.data.subarray(0, 4).toString('latin1') === 'RIFF') return audio.data;
      // Model cũ hoặc cấu hình khác có thể trả PCM thô; đóng gói để trình duyệt phát được.
      return pcmToWav(audio.data, pcmFormat(audio.mimeType).sampleRate);
    },
  };
}

// Lấy khối âm thanh cuối cùng trong phản hồi: SDK đặt ở output_audio, REST đặt trong steps[].content[].
function findAudio(body: InteractionBody) {
  const blocks: ContentBlock[] = [];
  const output = body.output_audio as ContentBlock | undefined;
  if (typeof output?.data === 'string') blocks.push(output);
  if (Array.isArray(body.steps)) {
    for (const step of body.steps as InteractionStep[]) {
      if (!Array.isArray(step?.content)) continue;
      for (const block of step.content as ContentBlock[]) {
        if (typeof block?.data === 'string' && block.type === 'audio') blocks.push(block);
      }
    }
  }
  const block = blocks.at(-1);
  if (!block) return undefined;
  const data = Buffer.from(block.data as string, 'base64');
  if (data.length === 0) return undefined;
  return { data, mimeType: typeof block.mime_type === 'string' ? block.mime_type : undefined };
}
