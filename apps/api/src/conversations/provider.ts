import { estimateTokens } from './context.js';

export type ChatMessage = { role: 'user' | 'assistant'; content: string };
// tokens: mức dùng thực tế nếu nhà cung cấp báo; thiếu thì dùng mức đã giữ chỗ.
export type ProviderReply = { text: string; tokens?: number };

// rejected: nhà cung cấp từ chối rõ ràng, không có kết quả/phí. invalid: đã xử lý nhưng phản hồi không dùng được.
// Mọi lỗi khác (mạng, timeout, 5xx) là "chưa xác định" và không được tự thử lại.
export class ProviderError extends Error {
  constructor(public kind: 'rejected' | 'invalid', public status?: number) { super(`Lỗi nhà cung cấp: ${kind}.`); }
}

export interface ConversationProvider {
  // systemPrompt chứa chỉ dẫn chung và chủ đề của buổi; provider chỉ chuyển tiếp, không tự thêm.
  reply(messages: ChatMessage[], signal: AbortSignal, systemPrompt: string): Promise<ProviderReply>;
  // Dịch một câu AI sang tiếng Việt (CHAKRA-119); chỉ trả bản dịch, không thêm giải thích.
  translate(text: string, signal: AbortSignal): Promise<ProviderReply>;
}

export const TRANSLATION_SYSTEM_PROMPT = [
  'Bạn là người dịch cho người học tiếng Anh trình độ A1-A2.',
  'Dịch câu tiếng Anh của trợ lý sang tiếng Việt tự nhiên, giữ đúng nghĩa và giọng thân thiện.',
  'Chỉ trả bản dịch, không thêm nhãn, giải thích hay câu hỏi.',
].join(' ');

export const fakeFeedbackReply = {
  priority: 'Dùng câu ngắn và rõ ràng',
  explanation: 'Câu trả lời nên có một ý chính và một động từ rõ ràng.',
  example: 'I usually practice English in the evening.',
};

// Chỉ giả lập; không có SDK, khóa hoặc lời gọi mạng tới nhà cung cấp.
export const fakeConversationProvider: ConversationProvider = {
  async reply(messages, signal, systemPrompt) {
    signal.throwIfAborted();
    if (systemPrompt.includes('English writing coach')) {
      const text = JSON.stringify(fakeFeedbackReply);
      return { text, tokens: messages.reduce((sum, message) => sum + estimateTokens(message.content), estimateTokens(text)) };
    }
    const input = messages.at(-1)?.content ?? '';
    const text = input.toLowerCase().includes('hello')
      ? 'Hello! What do you like to do in your free time?'
      : 'That sounds interesting. Can you tell me a little more?';
    return { text, tokens: messages.reduce((sum, message) => sum + estimateTokens(message.content), estimateTokens(text)) };
  },
  async translate(text, signal) {
    signal.throwIfAborted();
    // Tiền tố cố định để người thử biết đây là bản giả lập, không phải bản dịch của AI thật.
    const translated = `Bản dịch: ${text}`;
    return { text: translated, tokens: estimateTokens(text) + estimateTokens(translated) };
  },
};
