import type { Recording, RecordingErrorCode } from '../lib/audio-recorder';
import { MAX_AUDIO_SECONDS } from '../lib/audio-recorder';
import { MicIcon, RetryIcon, SpinnerIcon, StopIcon, TrashIcon, WarningIcon } from './icons';
import { useI18n } from '../i18n/useI18n';
import type { TranslationKey } from '../i18n/dictionary';

// Giữ phân biệt lý do micro bị chặn: denied, missing, unsupported hay failed.
const MIC_GUIDANCE: Record<RecordingErrorCode, TranslationKey> = {
  denied: 'recordingError.denied',
  missing: 'recordingError.missing',
  unsupported: 'recordingError.unsupported',
  failed: 'recordingError.failed',
};

type VoiceRecorderProps = {
  recording: Recording | null;
  seconds: number;
  audioBusy: boolean;
  pendingAudio: { turnId: string; blob: Blob; seconds: number } | null;
  audioError: TranslationKey | null;
  /** Lý do micro không dùng được; `null` khi chưa có lỗi quyền micro. */
  micError: RecordingErrorCode | null;
  busy: boolean;
  /** Ngoại tuyến: không cho bắt đầu ghi âm vì bản ghi không gửi được. */
  offline: boolean;
  onStart: () => void;
  onStop: () => void;
  onCancel: () => void;
  onResend: () => void;
  onDiscard: () => void;
  onCancelUpload: () => void;
};

function VoiceIdle({ busy, onStart }: { busy: boolean; onStart: () => void }) {
  const { t } = useI18n();
  return (
    <div className="voice-idle">
      <button type="button" className="voice-button" aria-label={t('practice.tapToSpeak')}
        disabled={busy} onClick={onStart}>
        <MicIcon />
      </button>
      <div className="voice-copy">
        <p className="voice-title">{t('practice.tapToSpeak')}</p>
        <p className="voice-hint">{t('practice.maxSeconds', { seconds: MAX_AUDIO_SECONDS })}</p>
      </div>
    </div>
  );
}

/** Bản ghi đang tắt khi mất mạng: icon xám và giải thích cần mạng. */
function VoiceOff() {
  const { t } = useI18n();
  return (
    <div className="voice-idle voice-off">
      <span className="voice-button voice-button-off" aria-hidden="true"><MicIcon /></span>
      <div className="voice-copy">
        <p className="voice-title">{t('practice.recorderOff')}</p>
        <p className="voice-hint">{t('practice.recorderOffHint')}</p>
      </div>
    </div>
  );
}

/** Thẻ viền đỏ khi micro bị chặn; vẫn cho gõ câu trả lời ở ô nhập bên dưới. */
function MicBlocked({ code, busy, onStart }: { code: RecordingErrorCode; busy: boolean; onStart: () => void }) {
  const { t } = useI18n();
  return (
    <>
      <div className="mic-alert" role="alert">
        <WarningIcon className="mic-alert-icon" />
        <div>
          <p className="mic-alert-copy"><strong>{t('practice.micUnavailable')}</strong> {t(MIC_GUIDANCE[code])}</p>
          <div className="mic-alert-actions">
            <button type="button" className="button button-secondary button-compact" disabled={busy} onClick={onStart}>
              <RetryIcon />
              {t('common.retry')}
            </button>
          </div>
        </div>
      </div>
      <p className="voice-hint">{t('practice.typeAnyway')}</p>
    </>
  );
}

function RecordingControls({ seconds, onStop, onCancel }: { seconds: number; onStop: () => void; onCancel: () => void }) {
  const { t } = useI18n();
  return (
    <>
      <p role="status" className="voice-title voice-timer">
        {t('practice.recordingProgress', { seconds, max: MAX_AUDIO_SECONDS })}
      </p>
      <div className="voice-actions">
        <button type="button" className="button button-primary button-compact" onClick={onStop}>
          <StopIcon />
          {t('practice.stopAndSend')}
        </button>
        <button type="button" className="button button-ghost button-compact" aria-label={t('practice.cancelRecording')} onClick={onCancel}>
          <TrashIcon />
          {t('practice.endCancel')}
        </button>
      </div>
    </>
  );
}

/** Bước 1/2: đang tải bản ghi lên, có nút hủy request. */
function UploadProgress({ onCancelUpload }: { onCancelUpload: () => void }) {
  const { t } = useI18n();
  return (
    <div className="voice-upload" role="status" aria-live="polite">
      <div className="voice-upload-head">
        <SpinnerIcon className="voice-upload-spinner" />
        <div>
          <p className="voice-title">{t('practice.uploadingTitle')}</p>
          <p className="voice-hint">{t('practice.uploadingStep')}</p>
        </div>
      </div>
      <button type="button" className="button button-secondary button-compact voice-upload-cancel" onClick={onCancelUpload}>
        {t('practice.endCancel')}
      </button>
      <p className="voice-hint">{t('practice.uploadingLocked')}</p>
    </div>
  );
}

function PendingAudio({ onResend, onDiscard }: { onResend: () => void; onDiscard: () => void }) {
  const { t } = useI18n();
  return (
    <div className="voice-actions">
      <p className="voice-title">{t('practice.pendingAudio')}</p>
      <button type="button" className="button button-primary button-compact" onClick={onResend}>
        <RetryIcon />
        {t('practice.resendAudio')}
      </button>
      <button type="button" className="button button-ghost button-compact" onClick={onDiscard}>
        {t('practice.discardAudio')}
      </button>
    </div>
  );
}

type RecorderMode = 'recording' | 'upload' | 'offline' | 'mic' | 'pending' | 'idle';

/** Chỉ một trạng thái của cụm ghi âm hiện tại một thời điểm. */
function recorderMode(props: Pick<VoiceRecorderProps, 'recording' | 'audioBusy' | 'offline' | 'micError' | 'pendingAudio'>): RecorderMode {
  if (props.recording) return 'recording';
  if (props.audioBusy) return 'upload';
  if (props.offline) return 'offline';
  if (props.micError) return 'mic';
  if (props.pendingAudio) return 'pending';
  return 'idle';
}

/** Ghi âm câu trả lời, báo lý do micro bị chặn, tải bản ghi và gửi lại khi lỗi. */
export function VoiceRecorder(props: VoiceRecorderProps) {
  const { t } = useI18n();
  const { recording, seconds, pendingAudio, audioError, micError, busy, onStart, onStop, onCancel, onResend, onDiscard, onCancelUpload } = props;
  const mode = recorderMode(props);
  return (
    <div className={`voice-recorder${recording ? ' is-recording' : ''}`} role="group" aria-label={t('practice.recorderLabel')}>
      {mode === 'recording' && <RecordingControls seconds={seconds} onStop={onStop} onCancel={onCancel} />}
      {mode === 'upload' && <UploadProgress onCancelUpload={onCancelUpload} />}
      {mode === 'offline' && <VoiceOff />}
      {mode === 'mic' && micError && <MicBlocked code={micError} busy={busy} onStart={onStart} />}
      {mode === 'pending' && pendingAudio && <PendingAudio onResend={onResend} onDiscard={onDiscard} />}
      {mode === 'idle' && <VoiceIdle busy={busy} onStart={onStart} />}
      {audioError && <p className="form-alert" role="alert">{t(audioError)}</p>}
    </div>
  );
}
