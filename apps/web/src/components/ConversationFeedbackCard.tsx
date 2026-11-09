import type { ConversationFeedback } from '@companion/shared';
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

type ConversationFeedbackCardProps = {
  feedback: ConversationFeedback | null;
  ending: boolean;
  /** Lỗi mạng/HTTP khi vừa gọi kết thúc, chưa có trạng thái góp ý từ máy chủ. */
  errorKey: TranslationKey | null;
  onRetry: () => void;
  /** Gọi lại end idempotent để chuyển pending quá hạn thành unknown. */
  onCheck: () => void;
};

/** Hiển thị đúng một góp ý ưu tiên, hoặc trạng thái lỗi/đang tạo và nút thử lại an toàn. */
export function ConversationFeedbackCard({ feedback, ending, errorKey, onRetry, onCheck }: ConversationFeedbackCardProps) {
  const { t } = useI18n();

  if (!ending && !feedback && !errorKey) return null;

  if (ending || (!errorKey && feedback?.status === 'pending')) {
    return (
      <section className="feedback-card" aria-label={t('feedback.eyebrow')}>
        <p className="feedback-eyebrow">{t('feedback.eyebrow')}</p>
        <p className="feedback-status" role="status">{t('feedback.pending')}</p>
        {!ending && feedback && (
          <button type="button" className="button button-secondary button-compact" onClick={onCheck}>
            {t('feedback.check')}
          </button>
        )}
      </section>
    );
  }

  if (errorKey) {
    return (
      <section className="feedback-card feedback-failed" aria-label={t('feedback.eyebrow')}>
        <p className="feedback-eyebrow">{t('feedback.eyebrow')}</p>
        <p className="form-alert" role="alert">{t(errorKey)}</p>
      </section>
    );
  }

  if (feedback && feedback.status === 'done') {
    return (
      <section className="feedback-card" aria-labelledby="feedback-title">
        <p className="feedback-eyebrow">{t('feedback.eyebrow')}</p>
        <h2 id="feedback-title" className="feedback-priority" lang="vi">{feedback.priority}</h2>
        <div className="feedback-section">
          <span className="feedback-label">{t('feedback.explanationLabel')}</span>
          <p lang="vi">{feedback.explanation}</p>
        </div>
        <div className="feedback-section">
          <span className="feedback-label">{t('feedback.exampleLabel')}</span>
          <p className="feedback-example" lang="en">{feedback.example}</p>
        </div>
      </section>
    );
  }

  if (!feedback) return null;
  const failureKey = feedbackFailureKey(feedback);
  return (
    <section className="feedback-card feedback-failed" aria-label={t('feedback.eyebrow')}>
      <p className="feedback-eyebrow">{t('feedback.eyebrow')}</p>
      <p className="form-alert" role="alert">{t(failureKey)}</p>
      {feedback.retryable && (
        <button type="button" className="button button-secondary button-compact" onClick={onRetry}>
          {t('feedback.retry')}
        </button>
      )}
    </section>
  );
}
