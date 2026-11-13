import { geminiAllowsTemperature, geminiThinkingConfig } from '../gemini-config.js';
import { ProviderError, TRANSLATION_SYSTEM_PROMPT, type ChatMessage, type ConversationProvider, type ProviderReply } from './provider.js';

const endpoint = 'https://generativelanguage.googleapis.com/v1beta/models';

type GeminiBody = {
  candidates?: { content?: { parts?: { text?: unknown; thought?: unknown }[] } }[];
  usageMetadata?: { totalTokenCount?: unknown };
};

type GeminiConfig = {
  apiKey: string;
  model: string;
  maxOutputTokens: number;
  translationMaxOutputTokens: number;
};

// Khóa chỉ đi qua header; không đưa vào URL, lỗi hoặc log. Mọi lỗi ném ra đều cố ý không chứa nội dung phản hồi.
export function geminiProvider(config: GeminiConfig, fetchImpl: typeof fetch = fetch): ConversationProvider {
  async function generate(
    systemPrompt: string,
    contents: { role: 'user' | 'model'; parts: { text: string }[] }[],
    maxOutputTokens: number,
    signal: AbortSignal,
    temperature: number,
  ): Promise<ProviderReply> {
    const response = await fetchImpl(`${endpoint}/${config.model}:generateContent`, {
      method: 'POST',
      signal,
      headers: { 'content-type': 'application/json', 'x-goog-api-key': config.apiKey },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents,
        // 2.5 dùng temperature; dòng 3.x đã bỏ tham số này và dùng thinkingLevel.
        generationConfig: {
          maxOutputTokens,
          ...(geminiAllowsTemperature(config.model)
            ? { temperature }
            : { thinkingConfig: geminiThinkingConfig(config.model) }),
        },
      }),
    });
    // 4xx: bị từ chối trước khi xử lý. 5xx/khác: không biết đã xử lý hay chưa → để lỗi thường (chưa xác định).
    if (response.status >= 400 && response.status < 500) throw new ProviderError('rejected', response.status);
    if (!response.ok) throw new Error('Nhà cung cấp trả mã trạng thái không mong đợi.');
    // Đọc thân trước: lỗi mạng ở đây là "chưa xác định"; chỉ lỗi cú pháp mới là phản hồi không hợp lệ.
    const raw = await response.text();
    try {
      const body = (JSON.parse(raw) ?? {}) as GeminiBody;
      const text = (body.candidates?.[0]?.content?.parts ?? [])
        .filter((part) => part.thought !== true && typeof part.text === 'string')
        .map((part) => part.text as string).join('').trim();
      const total = body.usageMetadata?.totalTokenCount;
      if (!text) throw new Error();
      return Number.isInteger(total) && (total as number) >= 0 ? { text, tokens: total as number } : { text };
    } catch {
      throw new ProviderError('invalid');
    }
  }

  return {
    reply(messages: ChatMessage[], signal, systemPrompt) {
      return generate(
        systemPrompt,
        messages.map((message) => ({ role: message.role === 'assistant' ? 'model' as const : 'user' as const, parts: [{ text: message.content }] })),
        config.maxOutputTokens,
        signal,
        0.7,
      );
    },
    translate(text, signal) {
      // Dịch chỉ gửi câu AI, không gửi lịch sử hội thoại; ngân sách đầu ra riêng để bản dịch không bị cắt.
      // temperature 0 để bản dịch bám sát nghĩa câu gốc hơn.
      return generate(TRANSLATION_SYSTEM_PROMPT, [{ role: 'user', parts: [{ text }] }], config.translationMaxOutputTokens, signal, 0);
    },
  };
}
