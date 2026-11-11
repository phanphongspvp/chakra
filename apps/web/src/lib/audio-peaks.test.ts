import { afterEach, describe, expect, it, vi } from 'vitest';
import { peaksFromChannelData, readAudioPeaks } from './audio-peaks';

const blob = () => new Blob(['fake-audio'], { type: 'audio/wav' });

afterEach(() => { vi.unstubAllGlobals(); });

describe('peaksFromChannelData', () => {
  it('chia mẫu thành số cột yêu cầu và chuẩn hóa theo cột to nhất', () => {
    const samples = new Float32Array(80);
    samples.fill(0.5, 0, 40);
    samples.fill(0.25, 40, 60);

    expect(peaksFromChannelData(samples, 4)).toEqual([1, 1, 0.5, 0]);
  });

  it('trả về toàn số 0 khi âm thanh im lặng thay vì chia cho 0', () => {
    expect(peaksFromChannelData(new Float32Array(40), 2)).toEqual([0, 0]);
  });

  it('trả về mảng rỗng khi không có mẫu hoặc số cột không hợp lệ', () => {
    expect(peaksFromChannelData(new Float32Array(0), 4)).toEqual([]);
    expect(peaksFromChannelData(new Float32Array(8), 0)).toEqual([]);
  });
});

describe('readAudioPeaks', () => {
  it('đọc thời lượng và peaks từ dữ liệu âm thanh thật', async () => {
    const close = vi.fn();
    class FakeAudioContext {
      close = close;
      decodeAudioData = vi.fn(async () => ({
        duration: 3.5,
        numberOfChannels: 1,
        getChannelData: () => new Float32Array([1, 1, 0, 0]),
      }));
    }
    vi.stubGlobal('AudioContext', FakeAudioContext);

    await expect(readAudioPeaks(blob(), 2)).resolves.toEqual({ duration: 3.5, peaks: [1, 0] });
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('trả về null khi trình duyệt không giải mã được âm thanh', async () => {
    class BrokenAudioContext {
      close = vi.fn();
      decodeAudioData = vi.fn(async () => { throw new DOMException('broken', 'EncodingError'); });
    }
    vi.stubGlobal('AudioContext', BrokenAudioContext);

    await expect(readAudioPeaks(blob())).resolves.toBeNull();
  });

  it('trả về null khi trình duyệt không hỗ trợ Web Audio', async () => {
    vi.stubGlobal('AudioContext', undefined);
    vi.stubGlobal('webkitAudioContext', undefined);

    await expect(readAudioPeaks(blob())).resolves.toBeNull();
  });
});
