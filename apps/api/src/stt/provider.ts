import { audioMimeTypes } from '@companion/shared';

export type AudioMimeType = (typeof audioMimeTypes)[number];

// rejected: nhà cung cấp từ chối rõ ràng, không có kết quả/phí. invalid: đã xử lý nhưng không dùng được.
// Mọi lỗi khác (mạng, timeout, 5xx) là "chưa xác định" và không được tự thử lại.
export class SttError extends Error {
  constructor(public kind: 'rejected' | 'invalid', public status?: number) { super(`Lỗi nhận dạng giọng nói: ${kind}.`); }
}

export interface SttProvider {
  transcribe(audio: Buffer, mimeType: AudioMimeType, signal: AbortSignal): Promise<string>;
}

// Chỉ giả lập; không có SDK, khóa hoặc lời gọi mạng tới nhà cung cấp.
export const fakeSttProvider: SttProvider = {
  async transcribe(_audio, _mimeType, signal) {
    signal.throwIfAborted();
    return 'Hello! I would like to practice speaking English.';
  },
};
