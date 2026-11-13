import { useEffect, useRef } from 'react';
import type { Turn } from '@companion/shared';
import { AudioWaveform } from './AudioWaveform';
import { GlobeIcon, MicIcon, PlayIcon, RetryIcon, SpinnerIcon, StopIcon, WarningIcon } from './icons';
import { formatDuration } from '../lib/format';
import { useI18n } from '../i18n/useI18n';
import type { TranslationKey } from '../i18n/dictionary';
import type { TurnTranslation } from '../hooks/useTurnTranslations';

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
  /** Bản dịch tiếng Việt của từng lượt AI (CHAKRA-119). */
  translation: (turnId: string) => TurnTranslation;
  /** Lỗi của lượt đang chờ gửi lại; nằm ngay dưới nội dung người dùng. */
  sendError: TranslationKey | null;
  /** Lượt chưa có trên máy chủ (lỗi mạng) để vẫn hiện nội dung và lỗi dưới nó. */
  pendingTurn: { turnId: string; input: string } | null;
  /** Bản ghi đang tải lên với số giây thật của bản ghi. */
  uploadingSeconds: number | null;
  /** Buổi đã kết thúc: chỉ đọc, không hiện nút chuẩn bị gửi lại. */
  locked: boolean;
  onPlay: (turnId: string) => void;
  onTranslate: (turnId: string) => void;
  onPrepareRetry: (turn: Turn) => void;
};

/** Nội dung hội thoại đã lưu cùng hàng phát giọng nói, lỗi gửi lượt và nút thử lại. */
export function ConversationTranscript({
  turns, busy, pending, audioBusy, recording, speech, speechError, speechMeta, speechProgress, speechLabel,
  translation, sendError, pendingTurn, uploadingSeconds, locked, onPlay, onTranslate, onPrepareRetry,
}: ConversationTranscriptProps) {
  const { t } = useI18n();
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // Đưa lượt mới vào vùng nhìn sau khi AI trả lời; không đụng tới layout khi không có phần tử.
    end.current?.scrollIntoView?.({ block: 'end' });
  }, [turns.length, pendingTurn !== null, uploadingSeconds !== null, sendError !== null]);

  if (turns.length === 0 && !pendingTurn && uploadingSeconds === null) {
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
            speechLabel={speechLabel} translation={translation} sendError={sendError} locked={locked} onPlay={onPlay}
            onTranslate={onTranslate} onPrepareRetry={onPrepareRetry} />
        </li>)}

        {uploadingSeconds !== null && (
          <li className="turn">
            <p className="turn-user turn-user-pending">
              {t('practice.uploadingBubble', { duration: formatDuration(uploadingSeconds) })}
            </p>
          </li>
        )}

        {pendingTurn && (
          <li className="turn">
            <p className="turn-user" lang="en">
              <span className="sr-only">{t('practice.you')} </span>{pendingTurn.input}
            </p>
            {sendError && <TurnFailure messageKey={sendError} />}
          </li>
        )}
      </ol>
      <div ref={end} />
    </>
  );
}

type TurnContentProps = Omit<ConversationTranscriptProps, 'turns' | 'pendingTurn' | 'uploadingSeconds'> & { turn: Turn };

function waveformLabel(meta: SpeechMeta | undefined, t: ReturnType<typeof useI18n>['t']) {
  if (meta?.duration == null) return t('practice.waveformUnknown');
  return t('practice.waveform', { duration: formatDuration(meta.duration) });
}

function TurnContent(props: TurnContentProps) {
  return props.turn.status === 'replied' ? <RepliedTurn {...props} /> : <StatusTurn {...props} />;
}

function RepliedTurn({
  turn, speech, speechError, speechMeta, speechProgress, speechLabel, translation, onPlay, onTranslate,
}: TurnContentProps) {
  const { t } = useI18n();
  return (
    <div className="turn-answer">
      <p className="turn-ai" lang="en">
        <span className="sr-only">{t('practice.ai')} </span>{turn.answer}
      </p>
      <SpeechRow speechKey={turn.turnId} speech={speech} speechError={speechError} speechMeta={speechMeta}
        speechProgress={speechProgress} speechLabel={speechLabel} onPlay={onPlay} />
      <TranslationRow turnId={turn.turnId} translation={translation(turn.turnId)} onTranslate={onTranslate} />
    </div>
  );
}

/** Nhãn nút theo trạng thái; `unknown` không có nút vì lần trước chưa rõ đã tính phí chưa. */
function translationLabelKey(status: TurnTranslation['status'], visible: boolean): TranslationKey | null {
  if (status === 'loading') return 'practice.translationLoading';
  if (status === 'done') return visible ? 'practice.translationHide' : 'practice.translationShowSaved';
  if (status === 'failed' || status === 'error') return 'practice.translationRetry';
  if (status === 'unknown') return null;
  return 'practice.translationShow';
}

/** Nút Dịch dưới câu AI: bản dịch chỉ hiện khi người học bấm, đọc bằng tiếng Việt. */
function TranslationRow({ turnId, translation, onTranslate }: {
  turnId: string;
  translation: TurnTranslation;
  onTranslate: (turnId: string) => void;
}) {
  const { t } = useI18n();
  const { status, visible, text, errorKey } = translation;
  const labelKey = translationLabelKey(status, visible);
  const label = labelKey ? t(labelKey) : null;
  return (
    <div className="translation">
      {label && (
        <button type="button" className="translation-toggle" disabled={status === 'loading'}
          onClick={() => onTranslate(turnId)}>
          {status === 'loading' ? <SpinnerIcon /> : <GlobeIcon />}
          {label}
        </button>
      )}
      {errorKey && <p className="form-alert" role="alert">{t(errorKey)}</p>}
      {status === 'done' && visible && text && <p className="translation-text" lang="vi">{text}</p>}
    </div>
  );
}

export type SpeechRowProps = Pick<ConversationTranscriptProps, 'speech' | 'speechError' | 'speechMeta' | 'speechProgress' | 'speechLabel' | 'onPlay'> & {
  /** Mã lượt AI, hoặc khóa riêng của câu ví dụ trong nhận xét. */
  speechKey: string;
};

/** Hàng phát: nút tròn, waveform, thời lượng thật sau khi đã tải, trạng thái và lỗi theo mã HTTP. */
export function SpeechRow({ speechKey, speech, speechError, speechMeta, speechProgress, speechLabel, onPlay }: SpeechRowProps) {
  const { t } = useI18n();
  const loading = speech?.turnId === speechKey && speech.state === 'loading';
  const playing = speech?.turnId === speechKey && speech.state === 'playing';
  const meta = speechMeta[speechKey];
  return (
    <>
      <div className="speech-row">
        <button type="button" className="speech-play" aria-label={speechLabel(speechKey)} disabled={loading}
          onClick={() => onPlay(speechKey)}>
          {playing ? <StopIcon /> : <PlayIcon />}
        </button>
        <AudioWaveform peaks={meta?.peaks ?? null} progress={playing ? speechProgress : 0} label={waveformLabel(meta, t)} />
        {meta?.duration != null && <span className="speech-time">{formatDuration(meta.duration)}</span>}
      </div>
      {loading && <p className="speech-note" role="status">{t('practice.speechLoading')}</p>}
      {playing && <p className="speech-note" role="status">{t('practice.speechPlaying')}</p>}
      {speechError?.turnId === speechKey && <p className="form-alert" role="alert">{t(speechError.key)}</p>}
    </>
  );
}

/** Lỗi gửi lượt nằm ngay dưới nội dung: icon cảnh báo đỏ và câu giải thích. */
function TurnFailure({ messageKey }: { messageKey: TranslationKey }) {
  const { t } = useI18n();
  return (
    <div className="turn-failure" role="alert">
      <WarningIcon className="turn-failure-icon" />
      <p>{t(messageKey)}</p>
    </div>
  );
}

function StatusTurn({ turn, busy, pending, audioBusy, recording, sendError, locked, onPrepareRetry }: TurnContentProps) {
  const { t } = useI18n();
  if (turn.status === 'unknown') return <p className="turn-status">{t('practice.unknown')}</p>;
  if (turn.status === 'failed') return <TurnFailure messageKey={sendError ?? 'practice.sendFailed'} />;
  return (
    <div className="turn-status">
      <p>{t('practice.transcribed')}</p>
      {!locked && (
        <button type="button" className="button button-secondary button-compact" disabled={busy || !!pending || audioBusy || !!recording}
          onClick={() => onPrepareRetry(turn)}>
          <RetryIcon />
          {t('practice.prepareRetry')}
        </button>
      )}
    </div>
  );
}
