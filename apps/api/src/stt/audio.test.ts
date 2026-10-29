import { describe, expect, it } from 'vitest';
import { hasAudioSignature, parseAudioMimeType } from './audio.js';

const bytes = (...values: number[]) => Buffer.from(values);

describe('định dạng âm thanh', () => {
  it('bỏ tham số codecs và chỉ nhận ba định dạng trình duyệt', () => {
    expect(parseAudioMimeType('audio/webm;codecs=opus')).toBe('audio/webm');
    expect(parseAudioMimeType('AUDIO/OGG')).toBe('audio/ogg');
    expect(parseAudioMimeType('audio/mp4')).toBe('audio/mp4');
    for (const value of ['audio/wav', 'video/webm', '', undefined]) expect(parseAudioMimeType(value)).toBeUndefined();
  });
  it('đối chiếu chữ ký container với MIME khai báo', () => {
    expect(hasAudioSignature(Buffer.concat([bytes(0x1a, 0x45, 0xdf, 0xa3), Buffer.alloc(8)]), 'audio/webm')).toBe(true);
    expect(hasAudioSignature(Buffer.from('OggS0000', 'latin1'), 'audio/ogg')).toBe(true);
    expect(hasAudioSignature(Buffer.concat([Buffer.from('0000', 'latin1'), Buffer.from('ftyp', 'latin1'), Buffer.alloc(8)]), 'audio/mp4')).toBe(true);
    expect(hasAudioSignature(Buffer.from('not audio'), 'audio/webm')).toBe(false);
    expect(hasAudioSignature(Buffer.from('OggS0000', 'latin1'), 'audio/webm')).toBe(false);
    expect(hasAudioSignature(Buffer.alloc(0), 'audio/ogg')).toBe(false);
  });
});
