import { silentWav } from './wav.js';

// rejected: nhà cung cấp từ chối rõ ràng, chưa tạo âm thanh nên không phát sinh phí. invalid: đã xử lý nhưng
// phản hồi không dùng được. Mọi lỗi khác (mạng, timeout, 5xx) là "chưa xác định" và không được tự thử lại.
export class TtsError extends Error {
  constructor(public kind: 'rejected' | 'invalid', public status?: number) { super(`Lỗi tạo giọng nói: ${kind}.`); }
}

// Trả WAV hoàn chỉnh để route gửi thẳng cho trình duyệt; không trả PCM thô.
export interface TtsProvider {
  synthesize(text: string, signal: AbortSignal): Promise<Buffer>;
}

// Chỉ giả lập; không có SDK, khóa hoặc lời gọi mạng tới nhà cung cấp.
export const fakeTtsProvider: TtsProvider = {
  async synthesize(text, signal) {
    signal.throwIfAborted();
    return silentWav(Math.min(0.5, Math.max(0.1, text.length / 400)));
  },
};
