import type { Conversation, ConversationListItem } from '@companion/shared';
import { SessionTopic } from './SessionTopic';
import { SpinnerIcon } from './icons';
import { useI18n } from '../i18n/useI18n';

export type SessionOption = ConversationListItem & { number: number };

type PracticeSessionsProps = {
  sessions: SessionOption[];
  /** Buổi đang mở; `null` khi chưa có buổi nào được chọn. */
  currentConversation: Conversation | null;
  /** Khóa chọn buổi khi buổi khác đang tải hoặc đang gửi. */
  disabled: boolean;
  nextCursor: string | null;
  loadingMore: boolean;
  loadMoreError: boolean;
  onOpenSession: (id: string) => void;
  onLoadMore: () => void;
};

/**
 * Cột danh sách buổi của bố cục desktop. Chỉ đọc các trang đã tải; buổi đang mở
 * có nền trắng và viền để nhận ra ngay. Tải thêm giữ nguyên danh sách khi lỗi.
 */
export function PracticeSessions({
  sessions, currentConversation, disabled, nextCursor, loadingMore, loadMoreError, onOpenSession, onLoadMore,
}: PracticeSessionsProps) {
  const { t, formatDay } = useI18n();
  const currentId = currentConversation?.id ?? null;
  return (
    <aside className="practice-sessions" aria-labelledby="practice-sessions-title">
      <h2 id="practice-sessions-title" className="practice-sessions-title">{t('practice.sessionsTitle')}</h2>
      {sessions.length === 0 ? (
        <p className="practice-sessions-empty">{t('practice.sessionsEmpty')}</p>
      ) : (
        <ul className="practice-sessions-list">
          {sessions.map((session) => (
            <li key={session.id}>
              <button type="button" className="session-row" aria-current={session.id === currentId ? 'true' : undefined}
                disabled={disabled} onClick={() => onOpenSession(session.id)}>
                <span className="session-row-meta">
                  {t('practice.sessionOption', { number: session.number, date: formatDay(session.createdAt) })}
                </span>
                {session.id === currentId
                  ? <span className="session-row-topic">{t('practice.sessionOpen')}</span>
                  : <SessionTopic className="session-row-topic" topicId={session.topic} topicTitle={session.topicTitle} />}
              </button>
            </li>
          ))}
        </ul>
      )}

      {loadMoreError && <p className="form-alert" role="alert">{t('practice.sessionsLoadMoreError')}</p>}
      {nextCursor && (
        <button type="button" className="button button-secondary button-compact practice-sessions-more"
          disabled={loadingMore || disabled} onClick={onLoadMore}>
          {loadingMore && <SpinnerIcon className="practice-sessions-spinner" />}
          {loadingMore ? t('practice.sessionsLoadingMore') : t('practice.sessionsLoadMore')}
        </button>
      )}
    </aside>
  );
}
