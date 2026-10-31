import { geminiAllowsTemperature, geminiThinkingConfig } from '../gemini-config.js';
import { SYSTEM_PROMPT } from './context.js';
import { ProviderError, type ConversationProvider } from './provider.js';

const endpoint = 'https://generativelanguage.googleapis.com/v1beta/models';

type GeminiBody = {
  candidates?: { content?: { parts?: { text?: unknown; thought?: unknown }[] } }[];
  usageMetadata?: { totalTokenCount?: unknown };
};

// Khóa chỉ đi qua header; không đưa vào URL, lỗi hoặc log. Mọi lỗi ném ra đều cố ý không chứa nội dung phản hồi.
export function geminiProvider(config: { apiKey: string; model: string; maxOutputTokens: number }, fetchImpl: typeof fetch = fetch): ConversationProvider {
  return {
    async reply(messages, signal) {
      const response = await fetchImpl(`${endpoint}/${config.model}:generateContent`, {
        method: 'POST',
        signal,
        headers: { 'content-type': 'application/json', 'x-goog-api-key': config.apiKey },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
          contents: messages.map((message) => ({ role: message.role === 'assistant' ? 'model' : 'user', parts: [{ text: message.content }] })),
          // 2.5 dùng temperature; dòng 3.x đã bỏ tham số này và dùng thinkingLevel.
          generationConfig: {
            maxOutputTokens: config.maxOutputTokens,
            ...(geminiAllowsTemperature(config.model)
              ? { temperature: 0.7 }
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
    },
  };
}
