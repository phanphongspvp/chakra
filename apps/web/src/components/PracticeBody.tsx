import type { Conversation, Turn } from '@companion/shared';
import type { Recording } from '../lib/audio-recorder';
import { ConversationTranscript } from './ConversationTranscript';
import { PracticeAlerts, PracticeIdleState } from './PracticeStates';
import { MilestoneCongrats } from './MilestoneCongrats';
import { PracticeEndPanel } from './PracticeEndPanel';
import { NewSessionConfirm } from './NewSessionConfirm';
import { PracticeFeedback } from './PracticeFeedback';
import { useI18n } from '../i18n/useI18n';
import type { TranslationKey } from '../i18n/dictionary';
import { useMilestoneCelebration } from '../hooks/useMilestoneCelebration';
import type { useSpeechPlayback } from '../hooks/useSpeechPlayback';
import type { useTurnTranslations } from '../hooks/useTurnTranslations';

type PracticeBodyProps = {
  conversation: Conversation | null;
  message: TranslationKey | null;
  busy: boolean;
  audioBusy: boolean;
  recording: Recording | null;
  pending: boolean;
  ending: boolean;
  locked: boolean;
  feedbackError: TranslationKey | null;
  feedbackView: boolean;
  backToFeedback: boolean;
  sendError: TranslationKey | null;
  pendingTurn: { turnId: string; input: string } | null;
  uploadSeconds: number | null;
  speech: ReturnType<typeof useSpeechPlayback>;
  translations: ReturnType<typeof useTurnTranslations>;
  confirmEnd: boolean;
  onCancelEnd: () => void;
  onConfirmEnd: () => void;
  /** Hộp xác nhận tạo buổi mới khi buổi đang mở còn lượt hoặc bản nháp (CHAKRA-144). */
  confirmNew: boolean;
  onCancelNew: () => void;
  onConfirmNew: () => void;
  onShowTranscript: () => void;
  onShowFeedback: () => void;
  onRetryFeedback: () => void;
  onCheckFeedback: () => void;
  /** Tạo buổi mới từ màn nhận xét (CHAKRA-144). */
  onCreateSession: () => void;
  /** Đang tạo buổi mới hoặc đang kết thúc: khóa nút tạo. */
  createDisabled: boolean;
  onNoteChange: (note: Conversation['note']) => void;
  onPlay: (turnId: string) => void;
  onTranslate: (turnId: string) => void;
  onPrepareRetry: (turn: Turn) => void;
  /** Người đang đăng nhập; không có thì bỏ qua lời chúc mốc. */
  userId?: string | undefined;
};

/** Vùng hội thoại cuộn: cảnh báo, hộp xác nhận, nhận xét cuối buổi hoặc bản chép lời. */
export function PracticeBody({
  conversation, message, busy, audioBusy, recording, pending, ending, locked, feedbackError, feedbackView,
  backToFeedback, sendError, pendingTurn, uploadSeconds, speech, translations, confirmEnd,
  onCancelEnd, onConfirmEnd, confirmNew, onCancelNew, onConfirmNew, onShowTranscript, onShowFeedback,
  onRetryFeedback, onCheckFeedback, onCreateSession, createDisabled, onNoteChange, onPlay, onTranslate,
  onPrepareRetry, userId,
}: PracticeBodyProps) {
  const { t } = useI18n();
  const celebration = useMilestoneCelebration(userId, conversation?.id ?? null, conversation?.endedAt != null);
  // Bảng nhập đang ẩn thì cảnh báo thao tác phải nằm trong vùng cuộn để vẫn thấy.
  const bodyAlerts = locked || conversation === null;
  return (
    <div className="practice-body">
      {bodyAlerts && <PracticeAlerts message={message} />}

      <PracticeEndPanel confirmEnd={confirmEnd} onCancel={onCancelEnd} onConfirm={onConfirmEnd} />
      <NewSessionConfirm open={confirmNew} onCancel={onCancelNew} onConfirm={onConfirmNew} />

      {feedbackView && conversation && (
        <>
          {celebration.milestone && (
            <MilestoneCongrats milestone={celebration.milestone} onDismiss={celebration.dismiss} />
          )}
          <PracticeFeedback conversation={conversation} ending={ending} errorKey={feedbackError}
            onRetry={onRetryFeedback} onCheck={onCheckFeedback} onCreate={onCreateSession}
            createDisabled={createDisabled} onShowTranscript={onShowTranscript} onNoteChange={onNoteChange}
            speech={speech} onPlay={onPlay} />
        </>
      )}

      {conversation && !feedbackView && (
        <>
          {backToFeedback && (
            <button type="button" className="button button-secondary button-compact feedback-back" autoFocus onClick={onShowFeedback}>
              {t('feedback.showFeedback')}
            </button>
          )}
          <ConversationTranscript key={conversation.id} turns={conversation.turns} busy={busy} pending={pending}
            audioBusy={audioBusy} recording={recording !== null} speech={speech.speech} speechError={speech.speechError}
            speechMeta={speech.speechMeta} speechProgress={speech.speechProgress} speechLabel={speech.speechLabel}
            translation={translations.translationFor} sendError={sendError} pendingTurn={pendingTurn}
            uploadingSeconds={uploadSeconds} locked={locked}
            onPlay={onPlay} onTranslate={onTranslate} onPrepareRetry={onPrepareRetry} />
        </>
      )}

      {!conversation && busy && <PracticeIdleState />}

      {!locked && <p className="practice-note">{t('practice.note')}</p>}
    </div>
  );
}
