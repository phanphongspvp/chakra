/**
 * Tính biên độ hiển thị của waveform từ dữ liệu âm thanh thật.
 * Không suy đoán thời lượng hay biên độ: nếu trình duyệt không giải mã được,
 * nơi gọi hiển thị thanh tiến trình đơn giản thay vì waveform giả.
 */

export type AudioPeaks = {
  /** Thời lượng thật đọc từ file âm thanh, tính bằng giây. */
  duration: number;
  /** Biên độ chuẩn hóa 0–1 cho từng cột, đã lấy căn trung bình bình phương. */
  peaks: number[];
};

/** Chia mẫu âm thanh thành các cột và chuẩn hóa theo cột to nhất. */
export function peaksFromChannelData(samples: Float32Array, bars: number): number[] {
  if (!Number.isFinite(bars) || bars < 1 || samples.length === 0) return [];
  const size = samples.length / bars;
  const values: number[] = [];
  for (let index = 0; index < bars; index += 1) {
    const start = Math.floor(index * size);
    const end = Math.min(samples.length, Math.max(start + 1, Math.floor((index + 1) * size)));
    let sum = 0;
    for (let cursor = start; cursor < end; cursor += 1) sum += samples[cursor]! ** 2;
    values.push(Math.sqrt(sum / (end - start)));
  }
  const max = Math.max(...values);
  if (max === 0) return values.map(() => 0);
  return values.map((value) => Math.round((value / max) * 100) / 100);
}

type DecodedAudio = {
  duration: number;
  getChannelData: (channel: number) => Float32Array;
};

type AudioContextLike = {
  decodeAudioData: (data: ArrayBuffer) => Promise<DecodedAudio>;
  close: () => Promise<void> | void;
};

type AudioContextConstructor = new () => AudioContextLike;

function audioContextConstructor(): AudioContextConstructor | null {
  const scope = globalThis as typeof globalThis & { webkitAudioContext?: AudioContextConstructor };
  return (scope.AudioContext as AudioContextConstructor | undefined) ?? scope.webkitAudioContext ?? null;
}

/** Đọc nội dung Blob; dùng FileReader khi môi trường không có Blob.arrayBuffer. */
async function readBlobBuffer(blob: Blob): Promise<ArrayBuffer> {
  if (typeof blob.arrayBuffer === 'function') return blob.arrayBuffer();
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = () => reject(reader.error ?? new Error('Không đọc được file âm thanh.'));
    reader.readAsArrayBuffer(blob);
  });
}

/** Đọc thời lượng và peaks của file WAV đã tải; trả `null` khi không đọc được. */
export async function readAudioPeaks(blob: Blob, bars = 40): Promise<AudioPeaks | null> {
  const Constructor = audioContextConstructor();
  if (!Constructor) return null;
  let context: AudioContextLike | null = null;
  try {
    context = new Constructor();
    const buffer = await context.decodeAudioData(await readBlobBuffer(blob));
    return { duration: buffer.duration, peaks: peaksFromChannelData(buffer.getChannelData(0), bars) };
  } catch {
    return null;
  } finally {
    if (context) {
      try { void Promise.resolve(context.close()).catch(() => undefined); } catch { /* đóng lỗi không ảnh hưởng phát lại */ }
    }
  }
}
