// Giới hạn này phải khớp STT_MAX_SECONDS của backend (mặc định 120 giây).
export const MAX_AUDIO_SECONDS = 120;

const PREFERRED_MIME_TYPES = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/mp4'];

export type RecordingErrorCode = 'denied' | 'missing' | 'unsupported' | 'failed';

export class RecordingError extends Error {
  constructor(public code: RecordingErrorCode) { super(code); }
}

export type Recording = {
  // MIME gốc gửi lên backend, ví dụ "audio/webm" (không kèm codecs).
  mimeType: string;
  // Blob khi dừng bình thường; null khi người dùng hủy; lỗi ghi âm thì reject.
  done: Promise<Blob | null>;
  stop(): void;
  cancel(): void;
};

export function selectRecordingMimeType(isSupported: (type: string) => boolean) {
  return PREFERRED_MIME_TYPES.find(isSupported);
}

function mapGetUserMediaError(error: unknown): RecordingError {
  const name = (error as { name?: string } | null)?.name;
  if (name === 'NotAllowedError' || name === 'SecurityError') return new RecordingError('denied');
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') return new RecordingError('missing');
  return new RecordingError('failed');
}

export async function startAudioRecording(onTick: (seconds: number) => void): Promise<Recording> {
  if (typeof MediaRecorder === 'undefined' || !navigator.mediaDevices?.getUserMedia) throw new RecordingError('unsupported');
  let mimeType: string | undefined;
  try {
    mimeType = selectRecordingMimeType((type) => MediaRecorder.isTypeSupported(type));
  } catch {
    mimeType = undefined;
  }
  if (!mimeType) throw new RecordingError('unsupported');

  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch (error) {
    throw mapGetUserMediaError(error);
  }

  let recorder: MediaRecorder;
  try {
    recorder = new MediaRecorder(stream, { mimeType });
  } catch {
    stream.getTracks().forEach((track) => track.stop());
    throw new RecordingError('failed');
  }

  const baseType = mimeType.split(';')[0]!;
  const chunks: Blob[] = [];
  let settled = false;
  let cancelled = false;
  const startedAt = Date.now();
  const timer: { id?: ReturnType<typeof setInterval> } = {};
  let resolveDone!: (value: Blob | null) => void;
  let rejectDone!: (error: unknown) => void;
  const done = new Promise<Blob | null>((resolve, reject) => { resolveDone = resolve; rejectDone = reject; });

  const cleanup = () => {
    if (timer.id) clearInterval(timer.id);
    stream.getTracks().forEach((track) => track.stop());
  };
  const settle = (value: Blob | null) => {
    if (settled) return;
    settled = true;
    cleanup();
    resolveDone(value);
  };
  const fail = (error: unknown) => {
    if (settled) return;
    settled = true;
    cleanup();
    rejectDone(error);
  };
  const stop = () => {
    try {
      if (recorder.state !== 'inactive') recorder.stop();
    } catch {
      fail(new RecordingError('failed'));
    }
  };

  recorder.ondataavailable = (event) => { if (event.data.size > 0) chunks.push(event.data); };
  recorder.onstop = () => settle(cancelled ? null : new Blob(chunks, { type: baseType }));
  recorder.onerror = () => fail(new RecordingError('failed'));

  try {
    recorder.start();
  } catch {
    settled = true;
    cleanup();
    throw new RecordingError('failed');
  }

  onTick(0);
  timer.id = setInterval(() => {
    // Tính theo đồng hồ thay vì đếm số lần hẹn giờ: trình duyệt có thể hoãn timer ở nền.
    const elapsed = Math.min(MAX_AUDIO_SECONDS, Math.floor((Date.now() - startedAt) / 1000));
    onTick(elapsed);
    if (elapsed >= MAX_AUDIO_SECONDS) stop();
  }, 1000);

  return {
    mimeType: baseType,
    done,
    stop,
    cancel() { cancelled = true; stop(); },
  };
}
