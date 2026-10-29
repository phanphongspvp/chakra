import { toneWav } from './wav.js';

// rejected: nhà cung cấp từ chối rõ ràng, chưa tạo âm thanh nên không phát sinh phí → được thử lại.
// invalid: đã xử lý nhưng phản hồi không dùng được, có thể đã tính phí → coi là "chưa xác định", không gọi lại.
// Mọi lỗi khác (mạng, timeout, 5xx) cũng là "chưa xác định" và không được tự thử lại.
export class TtsError extends Error {
  constructor(public kind: 'rejected' | 'invalid', public status?: number) { super(`Lỗi tạo giọng nói: ${kind}.`); }
}

// Trả WAV hoàn chỉnh để route gửi thẳng cho trình duyệt; không trả PCM thô.
export interface TtsProvider {
  synthesize(text: string, signal: AbortSignal): Promise<Buffer>;
}

// Chỉ giả lập; không có SDK, khóa hoặc lời gọi mạng tới nhà cung cấp.
// Trả tiếng bíp ngắn thay vì im lặng để người thử biết loa và luồng phát hoạt động.
export const fakeTtsProvider: TtsProvider = {
  async synthesize(text, signal) {
    signal.throwIfAborted();
    return toneWav(Math.min(0.6, Math.max(0.2, text.length / 400)));
  },
};
