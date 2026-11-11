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
    <div className={`voice-recorder${recording ? ' is-recording' : ''}`} role="group" aria-label={t('practice.recorderLabel')}>
      {!recording && !pendingAudio && (
        <div className="voice-idle">
          <button type="button" className="voice-button" aria-label={t('practice.tapToSpeak')}
            disabled={offline || busy || audioBusy || !!pending} onClick={onStart}>
            <MicIcon />
          </button>
          <div className="voice-copy">
            <p className="voice-title">{t('practice.tapToSpeak')}</p>
            <p className="voice-hint">{t('practice.maxSeconds', { seconds: MAX_AUDIO_SECONDS })}</p>
          </div>
        </div>
      )}

      {recording && (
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
      )}

      {audioBusy && <p role="status" className="voice-title">{t('practice.uploading')}</p>}

      {pendingAudio && !audioBusy && (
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
      )}

      {audioError && <p className="form-alert" role="alert">{t(audioError)}</p>}
    </div>
  );
}
