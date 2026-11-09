import type { Recording } from '../lib/audio-recorder';
import { MAX_AUDIO_SECONDS } from '../lib/audio-recorder';
import { MicIcon, RetryIcon, StopIcon, TrashIcon } from './icons';
import { useI18n } from '../i18n/useI18n';
import type { TranslationKey } from '../i18n/dictionary';

type VoiceRecorderProps = {
  recording: Recording | null;
  seconds: number;
  audioBusy: boolean;
  pendingAudio: { turnId: string; blob: Blob; seconds: number } | null;
  audioError: TranslationKey | null;
  busy: boolean;
  pending: boolean;
  /** Ngoại tuyến: không cho bắt đầu ghi âm vì bản ghi không gửi được. */
  offline: boolean;
  onStart: () => void;
  onStop: () => void;
  onCancel: () => void;
  onResend: () => void;
  onDiscard: () => void;
};

/** Ghi âm câu trả lời, gửi lại hoặc bỏ bản ghi chưa được xác nhận. */
export function VoiceRecorder({
  recording, seconds, audioBusy, pendingAudio, audioError, busy, pending, offline, onStart, onStop, onCancel, onResend, onDiscard,
}: VoiceRecorderProps) {
  const { t } = useI18n();
  return (
    <div className="voice-recorder" role="group" aria-label={t('practice.recorderLabel')}>
      {!recording && !pendingAudio && (
        <>
          <button type="button" className="button button-primary record-button" disabled={offline || busy || audioBusy || !!pending} onClick={onStart}>
            <MicIcon />
            {t('practice.record')}
          </button>
          <span className="meta">{t('practice.maxSeconds', { seconds: MAX_AUDIO_SECONDS })}</span>
        </>
      )}
      {recording && (
        <>
          <p role="status" className="recording-state">
            {t('practice.recordingProgress', { seconds, max: MAX_AUDIO_SECONDS })}
          </p>
          <button type="button" className="button button-primary button-compact" onClick={onStop}>
            <StopIcon />
            {t('practice.stopAndSend')}
          </button>
          <button type="button" className="button button-ghost button-compact" onClick={onCancel}>
            <TrashIcon />
            {t('practice.cancelRecording')}
          </button>
        </>
      )}
      {audioBusy && <p role="status" className="recording-state">{t('practice.uploading')}</p>}
      {pendingAudio && !audioBusy && (
        <>
          <p>{t('practice.pendingAudio')}</p>
          <button type="button" className="button button-primary button-compact" onClick={onResend}>
            <RetryIcon />
            {t('practice.resendAudio')}
          </button>
          <button type="button" className="button button-ghost button-compact" onClick={onDiscard}>
            {t('practice.discardAudio')}
          </button>
        </>
      )}
      {audioError && <p className="form-alert" role="alert">{t(audioError)}</p>}
    </div>
  );
}
