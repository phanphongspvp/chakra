import { audioMimeTypes } from '@companion/shared';

export type AudioMimeType = (typeof audioMimeTypes)[number];

// rejected: nhà cung cấp từ chối rõ ràng, không có kết quả/phí. empty: đã xử lý nhưng không có lời nói.
// invalid: đã xử lý nhưng không dùng được (bị chặn, bị cắt, sai cú pháp).
// Mọi lỗi khác (mạng, timeout, 5xx) là "chưa xác định" và không được tự thử lại.
export class SttError extends Error {
  constructor(public kind: 'rejected' | 'empty' | 'invalid', public status?: number) { super(`Lỗi nhận dạng giọng nói: ${kind}.`); }
}

// Nhận đường dẫn file tạm (ADR-006), không nhận Buffer: âm thanh đi qua đúng một bản tạm được dọn trong finally.
export interface SttProvider {
  transcribe(file: string, mimeType: AudioMimeType, signal: AbortSignal): Promise<string>;
}

// Chỉ giả lập; không có SDK, khóa hoặc lời gọi mạng tới nhà cung cấp.
export const fakeSttProvider: SttProvider = {
  async transcribe(_file, _mimeType, signal) {
    signal.throwIfAborted();
    return 'Hello! I would like to practice speaking English.';
  },
};
