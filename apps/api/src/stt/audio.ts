import { audioMimeTypeSchema } from '@companion/shared';

// MediaRecorder gửi kèm tham số, ví dụ "audio/webm;codecs=opus"; chỉ phần MIME gốc được dùng.
export function parseAudioMimeType(value: string | undefined) {
  const base = value?.split(';')[0]?.trim().toLowerCase();
  return audioMimeTypeSchema.safeParse(base).success ? audioMimeTypeSchema.parse(base) : undefined;
}

// Chặn file giả mạo: đối chiếu chữ ký container với MIME khai báo trước khi gọi nhà cung cấp.
export function hasAudioSignature(audio: Buffer, mimeType: 'audio/webm' | 'audio/ogg' | 'audio/mp4') {
  if (mimeType === 'audio/webm') return audio.length >= 4 && audio[0] === 0x1a && audio[1] === 0x45 && audio[2] === 0xdf && audio[3] === 0xa3;
  if (mimeType === 'audio/ogg') return audio.length >= 4 && audio.subarray(0, 4).toString('latin1') === 'OggS';
  return audio.length >= 12 && audio.subarray(4, 8).toString('latin1') === 'ftyp';
}
