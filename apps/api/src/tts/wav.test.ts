import { describe, expect, it } from 'vitest';
import { pcmFormat, pcmToWav, silentWav, toneWav } from './wav.js';

describe('đóng gói PCM thành WAV', () => {
  it('ghi header 44 byte đúng thông số', () => {
    const wav = pcmToWav(Buffer.alloc(8), 24000, 1, 16);
    expect(wav.length).toBe(52);
    expect(wav.subarray(0, 4).toString('latin1')).toBe('RIFF');
    expect(wav.readUInt32LE(4)).toBe(44);
    expect(wav.subarray(8, 16).toString('latin1')).toBe('WAVEfmt ');
    expect(wav.readUInt16LE(20)).toBe(1);
    expect(wav.readUInt16LE(22)).toBe(1);
    expect(wav.readUInt32LE(24)).toBe(24000);
    expect(wav.readUInt32LE(28)).toBe(48000);
    expect(wav.readUInt16LE(34)).toBe(16);
    expect(wav.subarray(36, 40).toString('latin1')).toBe('data');
    expect(wav.readUInt32LE(40)).toBe(8);
  });
  it('âm thanh im lặng có độ dài theo giây', () => {
    const wav = silentWav(0.1, 24000);
    expect(wav.readUInt32LE(40)).toBe(4800);
  });
  it('tiếng bíp của bản giả lập có mẫu khác 0 để nghe được', () => {
    const wav = toneWav(0.1, 24000);
    expect(wav.subarray(0, 4).toString('latin1')).toBe('RIFF');
    expect(wav.readUInt32LE(40)).toBe(4800);
    const samples = new Int16Array(wav.buffer, wav.byteOffset + 44, wav.readUInt32LE(40) / 2);
    expect(samples.some((value) => value !== 0)).toBe(true);
    expect(Math.max(...samples.map(Math.abs))).toBeLessThanOrEqual(32767);
  });
  it('đọc tần số mẫu từ MIME của Gemini, mặc định 24 kHz', () => {
    expect(pcmFormat('audio/L16;codec=pcm;rate=16000').sampleRate).toBe(16000);
    expect(pcmFormat('audio/L16;codec=pcm;rate=24000').sampleRate).toBe(24000);
    expect(pcmFormat(undefined).sampleRate).toBe(24000);
    expect(pcmFormat('audio/L16;rate=999999').sampleRate).toBe(24000);
  });
});
