import type { Turn } from '@companion/shared';
import { MicIcon, PlayIcon, RetryIcon, StopIcon } from './icons';
import { useI18n } from '../i18n/useI18n';
import type { TranslationKey } from '../i18n/dictionary';

export type SpeechState = { turnId: string; state: 'loading' | 'playing' } | null;
export type SpeechError = { turnId: string; key: TranslationKey } | null;

type ConversationTranscriptProps = {
  turns: Turn[];
  busy: boolean;
  pending: boolean;
  audioBusy: boolean;
  recording: boolean;
  speech: SpeechState;
  speechError: SpeechError;
  speechLabel: (turnId: string) => string;
  onPlay: (turnId: string) => void;
  onPrepareRetry: (turn: Turn) => void;
};

/** Nội dung hội thoại đã lưu cùng nút phát giọng nói và thử lại. */
export function ConversationTranscript({
  turns, busy, pending, audioBusy, recording, speech, speechError, speechLabel, onPlay, onPrepareRetry,
}: ConversationTranscriptProps) {
  const { t } = useI18n();
  return (
    <div className="transcript-card">
      {turns.length === 0 ? (
        <div className="transcript-empty">
          <MicIcon className="empty-icon" />
          <p>{t('practice.emptyTranscript')}</p>
        </div>
      ) : (
        <ol className="conversation-turns" aria-label={t('practice.transcriptLabel')}>
          {turns.map((turn) => <li key={turn.turnId} className="turn">
            <p className="bubble bubble-user">
              <span className="bubble-label">{t('practice.you')}</span> <span lang="en">{turn.input}</span>
            </p>
            <TurnContent turn={turn} busy={busy} pending={pending} audioBusy={audioBusy} recording={recording}
              speech={speech} speechError={speechError} speechLabel={speechLabel} onPlay={onPlay} onPrepareRetry={onPrepareRetry} />
          </li>)}
        </ol>
      )}
    </div>
  );
}

type TurnContentProps = Omit<ConversationTranscriptProps, 'turns'> & { turn: Turn };

function TurnContent({ turn, busy, pending, audioBusy, recording, speech, speechError, speechLabel, onPlay, onPrepareRetry }: TurnContentProps) {
  const { t } = useI18n();
  if (turn.status === 'replied') {
    const loading = speech?.turnId === turn.turnId && speech.state === 'loading';
    const playing = speech?.turnId === turn.turnId && speech.state === 'playing';
    return (
      <div className="bubble bubble-ai">
        <p className="bubble-text">
          <span className="bubble-label">{t('practice.ai')}</span> <span lang="en">{turn.answer}</span>
        </p>
        <div className="speech-controls">
          <button type="button" className="button button-ghost button-compact" onClick={() => onPlay(turn.turnId)} disabled={loading}>
            {playing ? <StopIcon /> : <PlayIcon />}
            {speechLabel(turn.turnId)}
          </button>
          {speechError?.turnId === turn.turnId && <span className="form-alert" role="alert">{t(speechError.key)}</span>}
        </div>
      </div>
    );
  }

  if (turn.status === 'unknown') {
    return <p className="bubble bubble-ai bubble-muted">{t('practice.unknown')}</p>;
  }

  return (
    <div className="bubble bubble-ai bubble-muted">
      <p>{turn.status === 'transcribed' ? t('practice.transcribed') : t('practice.failed')}</p>
      <button type="button" className="button button-secondary button-compact" disabled={busy || !!pending || audioBusy || !!recording}
        onClick={() => onPrepareRetry(turn)}>
        <RetryIcon />
        {t('practice.prepareRetry')}
      </button>
    </div>
  );
}
