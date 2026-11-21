import type { Conversation, ConversationFeedback } from '@companion/shared';
import { SessionNote } from './SessionNote';
import { SpeechRow } from './ConversationTranscript';
import { FEEDBACK_SPEECH_KEY, type useSpeechPlayback } from '../hooks/useSpeechPlayback';
import { CheckCircleIcon, SpinnerIcon, WarningIcon } from './icons';
import { useI18n } from '../i18n/useI18n';
import type { TranslationKey } from '../i18n/dictionary';

const FAILURE_KEYS: Record<string, TranslationKey> = {
  'failed:quota': 'feedbackError.quota',
  'failed:provider': 'feedbackError.provider',
  'failed:empty': 'feedbackError.empty',
  'unknown:timeout': 'feedbackError.unknown',
  'unknown:invalid': 'feedbackError.unknown',
  'unknown:error': 'feedbackError.unknown',
};

function feedbackFailureKey(feedback: ConversationFeedback): TranslationKey {
  return FAILURE_KEYS[`${feedback.status}:${feedback.reason}`] ?? 'feedbackError.unknown';
}

type PracticeFeedbackProps = {
  conversation: Conversation;
  /** Đang gọi máy chủ để tạo nhận xét. */
  ending: boolean;
  /** Lỗi mạng/HTTP khi vừa gọi kết thúc, chưa có trạng thái nhận xét từ máy chủ. */
  errorKey: TranslationKey | null;
  /** Thử lại nhận xét `failed` và `retryable`; không dùng cho `unknown`. */
  onRetry: () => void;
  /** Gọi lại end idempotent để kiểm tra; không tạo nhận xét thứ hai. */
  onCheck: () => void;
  onShowTranscript: () => void;
  onNoteChange: (note: Conversation['note']) => void;
  /** Tạo buổi mới ngay từ màn nhận xét (CHAKRA-144); buổi cũ đã kết thúc nên không cần xác nhận. */
  onCreate: () => void;
  /** Đang tạo buổi mới hoặc đang kết thúc: khóa nút để không tạo trùng. */
  createDisabled: boolean;
  speech: ReturnType<typeof useSpeechPlayback>;
  /** Chỉ phát khi người dùng bấm; không tự phát khi mở màn nhận xét. */
  onPlay: (key: string) => void;
};

type FeedbackActionsProps = Pick<PracticeFeedbackProps,
  'conversation' | 'onShowTranscript' | 'onNoteChange' | 'onCreate' | 'createDisabled'>;

function FeedbackActions({ conversation, onCreate, createDisabled, onShowTranscript, onNoteChange }: FeedbackActionsProps) {
  const { t } = useI18n();
  return (
    <div className="feedback-actions">
      <button type="button" className="button button-primary" onClick={onShowTranscript}>
        {t('feedback.reviewTranscript')}
      </button>
      <button type="button" className="button button-secondary" disabled={createDisabled} onClick={onCreate}>
        {t('practice.new')}
      </button>
      <SessionNote variant="page" conversationId={conversation.id} note={conversation.note} onChange={onNoteChange} />
    </div>
  );
}

function PendingFeedback() {
  const { t } = useI18n();
  return (
    <div className="feedback-state" role="status" aria-live="polite">
      <SpinnerIcon className="feedback-spinner" />
      <h2 className="feedback-state-title">{t('feedback.pendingTitle')}</h2>
      <p className="feedback-state-hint">{t('feedback.pendingHint')}</p>
    </div>
  );
}

function ReadyFeedback({ feedback, speech, onPlay }: Pick<PracticeFeedbackProps, 'speech' | 'onPlay'> & {
  feedback: Extract<ConversationFeedback, { status: 'done' }>;
}) {
  const { t } = useI18n();
  return (
    <>
      <p className="feedback-status-line feedback-success" role="status">
        <CheckCircleIcon />
        {t('feedback.ready')}
      </p>
      <div className="feedback-block">
        <p className="feedback-label">{t('feedback.priorityLabel')}</p>
        <h2 className="feedback-priority" lang="vi">{feedback.priority}</h2>
        <p className="feedback-explanation" lang="vi">{feedback.explanation}</p>
      </div>
      <div className="feedback-example-block">
        <p className="feedback-label">{t('feedback.exampleTitle')}</p>
        <p className="feedback-example" lang="en">{feedback.example}</p>
        <SpeechRow speechKey={FEEDBACK_SPEECH_KEY} speech={speech.speech} speechError={speech.speechError}
          speechMeta={speech.speechMeta} speechProgress={speech.speechProgress} speechLabel={speech.speechLabel} onPlay={onPlay} />
      </div>
    </>
  );
}

/** Nhận xét cuối buổi: đang tạo, thất bại, chưa rõ kết quả hoặc đã sẵn sàng. */
export function PracticeFeedback({
  conversation, ending, errorKey, onRetry, onCheck, onShowTranscript, onNoteChange, onCreate, createDisabled, speech, onPlay,
}: PracticeFeedbackProps) {
  const { t } = useI18n();
  const feedback = conversation.feedback;
  // Mọi trạng thái góp ý đều có Buổi mới, Xem lại hội thoại và Ghi chú (CHAKRA-144).
  const actions = (
    <FeedbackActions conversation={conversation} onCreate={onCreate} createDisabled={createDisabled}
      onShowTranscript={onShowTranscript} onNoteChange={onNoteChange} />
  );

  if (errorKey) {
    return (
      <div className="feedback-view">
        <div className="feedback-state feedback-state-failed" role="alert">
          <p className="feedback-status-line feedback-error"><WarningIcon />{t('feedback.failedTitle')}</p>
          <p className="feedback-state-hint">{t(errorKey)}</p>
          <button type="button" className="button button-secondary button-compact" onClick={onCheck}>
            {t('feedback.retry')}
          </button>
        </div>
        {actions}
      </div>
    );
  }

  if (ending || feedback?.status === 'pending') {
    return (
      <div className="feedback-view">
        <PendingFeedback />
        {actions}
      </div>
    );
  }

  if (!feedback) {
    return (
      <div className="feedback-view">
        <div className="feedback-state">
          <p className="feedback-state-hint">{t('feedback.missing')}</p>
        </div>
        {actions}
      </div>
    );
  }

  if (feedback.status === 'failed' || feedback.status === 'unknown') {
    const isUnknown = feedback.status === 'unknown';
    return (
      <div className="feedback-view">
        <div className="feedback-state feedback-state-failed" role="alert">
          <p className="feedback-status-line feedback-error">
            <WarningIcon />
            {isUnknown ? t('feedback.unknownTitle') : t('feedback.failedTitle')}
          </p>
          <p className="feedback-state-hint">{t(feedbackFailureKey(feedback))}</p>
          {isUnknown
            ? <button type="button" className="button button-secondary button-compact" onClick={onCheck}>{t('feedback.checkAgain')}</button>
            : feedback.retryable && (
              <button type="button" className="button button-secondary button-compact" onClick={onRetry}>{t('feedback.retry')}</button>
            )}
        </div>
        {actions}
      </div>
    );
  }

  return (
    <div className="feedback-view">
      <ReadyFeedback feedback={feedback} speech={speech} onPlay={onPlay} />
      {actions}
    </div>
  );
}
