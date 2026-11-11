import { useEffect, useRef } from 'react';
import type { Turn } from '@companion/shared';
import { AudioWaveform } from './AudioWaveform';
import { MicIcon, PlayIcon, RetryIcon, StopIcon } from './icons';
import { formatDuration } from '../lib/format';
import { useI18n } from '../i18n/useI18n';
import type { TranslationKey } from '../i18n/dictionary';

export type SpeechState = { turnId: string; state: 'loading' | 'playing' } | null;
export type SpeechError = { turnId: string; key: TranslationKey } | null;
export type SpeechMeta = { duration: number | null; peaks: number[] | null };

type ConversationTranscriptProps = {
  turns: Turn[];
  busy: boolean;
  pending: boolean;
  audioBusy: boolean;
  recording: boolean;
  speech: SpeechState;
  speechError: SpeechError;
  /** Thời lượng và biên độ thật của âm thanh đã tải cho từng lượt. */
  speechMeta: Record<string, SpeechMeta>;
  /** Tiến trình phát của lượt đang phát, 0–1. */
  speechProgress: number;
  speechLabel: (turnId: string) => string;
  onPlay: (turnId: string) => void;
  onPrepareRetry: (turn: Turn) => void;
};

/** Nội dung hội thoại đã lưu cùng hàng phát giọng nói và nút thử lại. */
export function ConversationTranscript({
  turns, busy, pending, audioBusy, recording, speech, speechError, speechMeta, speechProgress, speechLabel, onPlay, onPrepareRetry,
}: ConversationTranscriptProps) {
  const { t } = useI18n();
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // Đưa lượt mới vào vùng nhìn sau khi AI trả lời; không đụng tới layout khi không có phần tử.
    end.current?.scrollIntoView?.({ block: 'end' });
  }, [turns.length]);

  if (turns.length === 0) {
    return (
      <div className="practice-state">
        <span className="empty-icon-wrap"><MicIcon /></span>
        <p>{t('practice.emptyTranscript')}</p>
      </div>
    );
  }

  return (
    <>
      <ol className="conversation-turns" aria-label={t('practice.transcriptLabel')}>
        {turns.map((turn) => <li key={turn.turnId} className="turn">
          <p className="turn-user" lang="en">
            <span className="sr-only">{t('practice.you')} </span>{turn.input}
          </p>
          <TurnContent turn={turn} busy={busy} pending={pending} audioBusy={audioBusy} recording={recording}
            speech={speech} speechError={speechError} speechMeta={speechMeta} speechProgress={speechProgress}
            speechLabel={speechLabel} onPlay={onPlay} onPrepareRetry={onPrepareRetry} />
        </li>)}
      </ol>
      <div ref={end} />
    </>
  );
}

type TurnContentProps = Omit<ConversationTranscriptProps, 'turns'> & { turn: Turn };

function waveformLabel(meta: SpeechMeta | undefined, t: ReturnType<typeof useI18n>['t']) {
  if (meta?.duration == null) return t('practice.waveformUnknown');
  return t('practice.waveform', { duration: formatDuration(meta.duration) });
}

function TurnContent(props: TurnContentProps) {
  return props.turn.status === 'replied' ? <RepliedTurn {...props} /> : <StatusTurn {...props} />;
}

function RepliedTurn({
  turn, speech, speechError, speechMeta, speechProgress, speechLabel, onPlay,
}: TurnContentProps) {
  const { t } = useI18n();
  const loading = speech?.turnId === turn.turnId && speech.state === 'loading';
  const playing = speech?.turnId === turn.turnId && speech.state === 'playing';
  const meta = speechMeta[turn.turnId];
  return (
    <div className="turn-answer">
      <p className="turn-ai" lang="en">
        <span className="sr-only">{t('practice.ai')} </span>{turn.answer}
      </p>
      <div className="speech-row">
        <button type="button" className="speech-play" aria-label={speechLabel(turn.turnId)} disabled={loading}
          onClick={() => onPlay(turn.turnId)}>
          {playing ? <StopIcon /> : <PlayIcon />}
        </button>
        <AudioWaveform peaks={meta?.peaks ?? null} progress={playing ? speechProgress : 0} label={waveformLabel(meta, t)} />
        {meta?.duration != null && <span className="speech-time">{formatDuration(meta.duration)}</span>}
      </div>
      {loading && <p className="speech-note" role="status">{t('practice.speechLoading')}</p>}
      {playing && <p className="speech-note" role="status">{t('practice.speechPlaying')}</p>}
      {speechError?.turnId === turn.turnId && <p className="form-alert" role="alert">{t(speechError.key)}</p>}
    </div>
  );
}

const STATUS_MESSAGES: Record<Turn['status'], TranslationKey | null> = {
  replied: null,
  failed: 'practice.failed',
  transcribed: 'practice.transcribed',
  unknown: 'practice.unknown',
};

function StatusTurn({ turn, busy, pending, audioBusy, recording, onPrepareRetry }: TurnContentProps) {
  const { t } = useI18n();
  const message = t(STATUS_MESSAGES[turn.status] ?? 'practice.unknown');
  if (turn.status === 'unknown') return <p className="turn-status">{message}</p>;
  return (
    <div className="turn-status">
      <p>{message}</p>
      <button type="button" className="button button-secondary button-compact" disabled={busy || !!pending || audioBusy || !!recording}
        onClick={() => onPrepareRetry(turn)}>
        <RetryIcon />
        {t('practice.prepareRetry')}
      </button>
    </div>
  );
}
