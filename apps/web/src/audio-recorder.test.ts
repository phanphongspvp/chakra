import { afterEach, describe, expect, it, vi } from 'vitest';
import { MAX_AUDIO_SECONDS, selectRecordingMimeType, startAudioRecording } from './audio-recorder';

type FakeTrack = { stop: ReturnType<typeof vi.fn> };

class FakeMediaRecorder {
  static supported = ['audio/webm;codecs=opus'];
  static instances: FakeMediaRecorder[] = [];
  static isTypeSupported(type: string) { return FakeMediaRecorder.supported.includes(type); }
  state = 'inactive';
  ondataavailable: ((event: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  onerror: (() => void) | null = null;
  constructor(_stream: unknown, public options: { mimeType: string }) { FakeMediaRecorder.instances.push(this); }
  start() { this.state = 'recording'; }
  stop() {
    this.state = 'inactive';
    this.ondataavailable?.({ data: new Blob(['fake-audio'], { type: this.options.mimeType }) });
    this.onstop?.();
  }
}

const install = (options: { getUserMedia?: ReturnType<typeof vi.fn>; recorder?: typeof FakeMediaRecorder | undefined } = {}) => {
  FakeMediaRecorder.instances = [];
  const tracks: FakeTrack[] = [{ stop: vi.fn() }];
  const getUserMedia = options.getUserMedia ?? vi.fn().mockResolvedValue({ getTracks: () => tracks });
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia } });
  vi.stubGlobal('MediaRecorder', options.recorder === undefined ? FakeMediaRecorder : options.recorder);
  return { getUserMedia, tracks };
};

afterEach(() => {
  Reflect.deleteProperty(navigator, 'mediaDevices');
  vi.unstubAllGlobals();
});

describe('ghi âm trên trình duyệt', () => {
  it('chọn định dạng ưu tiên mà trình duyệt hỗ trợ', () => {
    expect(selectRecordingMimeType((type) => type === 'audio/ogg;codecs=opus')).toBe('audio/ogg;codecs=opus');
    expect(selectRecordingMimeType((type) => type === 'audio/mp4')).toBe('audio/mp4');
    expect(selectRecordingMimeType(() => false)).toBeUndefined();
    expect(MAX_AUDIO_SECONDS).toBe(120);
  });

  it('dừng ghi trả Blob đúng MIME và giải phóng micro', async () => {
    const { tracks } = install();
    const onTick = vi.fn();
    const recording = await startAudioRecording(onTick);
    expect(recording.mimeType).toBe('audio/webm');
    expect(onTick).toHaveBeenCalledWith(0);
    recording.stop();
    const blob = await recording.done;
    expect(blob?.type).toBe('audio/webm');
    expect(blob?.size).toBeGreaterThan(0);
    expect(tracks[0]!.stop).toHaveBeenCalled();
  });

  it('hủy trả null và không tạo Blob', async () => {
    install();
    const recording = await startAudioRecording(vi.fn());
    recording.cancel();
    await expect(recording.done).resolves.toBeNull();
  });

  it('phân loại lỗi quyền micro, thiếu micro và trình duyệt không hỗ trợ', async () => {
    install({ getUserMedia: vi.fn().mockRejectedValue(Object.assign(new Error('denied'), { name: 'NotAllowedError' })) });
    await expect(startAudioRecording(vi.fn())).rejects.toMatchObject({ code: 'denied' });

    install({ getUserMedia: vi.fn().mockRejectedValue(Object.assign(new Error('missing'), { name: 'NotFoundError' })) });
    await expect(startAudioRecording(vi.fn())).rejects.toMatchObject({ code: 'missing' });

    install();
    vi.stubGlobal('MediaRecorder', undefined);
    await expect(startAudioRecording(vi.fn())).rejects.toMatchObject({ code: 'unsupported' });
  });

  it('từ chối khi không có định dạng phù hợp', async () => {
    install();
    FakeMediaRecorder.supported = [];
    await expect(startAudioRecording(vi.fn())).rejects.toMatchObject({ code: 'unsupported' });
    FakeMediaRecorder.supported = ['audio/webm;codecs=opus'];
  });
});
