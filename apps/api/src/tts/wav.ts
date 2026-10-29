// Gemini TTS trả PCM thô (mặc định 24 kHz, mono, 16 bit). Trình duyệt phát WAV trực tiếp,
// nên backend chỉ thêm header 44 byte thay vì chuyển mã bằng thư viện ngoài.
const HEADER_BYTES = 44;

export function pcmToWav(pcm: Buffer, sampleRate = 24000, channels = 1, bitsPerSample = 16) {
  const blockAlign = (channels * bitsPerSample) / 8;
  const header = Buffer.alloc(HEADER_BYTES);
  header.write('RIFF', 0, 'latin1');
  header.writeUInt32LE(HEADER_BYTES - 8 + pcm.length, 4);
  header.write('WAVE', 8, 'latin1');
  header.write('fmt ', 12, 'latin1');
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(channels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * blockAlign, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write('data', 36, 'latin1');
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

// WAV im lặng hợp lệ dùng cho kiểm thử cần âm thanh nhưng không cần nghe.
export function silentWav(seconds = 0.2, sampleRate = 24000) {
  return pcmToWav(Buffer.alloc(Math.round(seconds * sampleRate) * 2), sampleRate);
}

// WAV có tiếng bíp ngắn cho nhà cung cấp giả lập: người thử nghe được để biết loa và luồng phát hoạt động.
export function toneWav(seconds = 0.4, sampleRate = 24000, frequency = 440) {
  const samples = Math.round(seconds * sampleRate);
  const pcm = Buffer.alloc(samples * 2);
  const amplitude = Math.round(0.2 * 32767);
  // Giảm dần ở hai đầu để không có tiếng "tách".
  const fade = sampleRate * 0.02;
  for (let index = 0; index < samples; index++) {
    const edge = Math.min(1, index / fade, (samples - index) / fade);
    pcm.writeInt16LE(Math.round(Math.sin((2 * Math.PI * frequency * index) / sampleRate) * amplitude * edge), index * 2);
  }
  return pcmToWav(pcm, sampleRate);
}

// Đọc mẫu/bit từ MIME của Gemini, ví dụ "audio/L16;codec=pcm;rate=24000".
export function pcmFormat(mimeType: string | undefined) {
  const rate = mimeType?.match(/rate=(\d{3,6})/)?.[1];
  const sampleRate = rate === undefined ? 24000 : Number(rate);
  return { sampleRate: Number.isInteger(sampleRate) && sampleRate >= 8000 && sampleRate <= 96000 ? sampleRate : 24000, bitsPerSample: 16 };
}
