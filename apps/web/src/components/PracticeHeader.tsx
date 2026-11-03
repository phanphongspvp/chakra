import type { Conversation, ConversationSummary } from '@companion/shared';
import { HistoryIcon, MicIcon } from './icons';
import { SessionTopic } from './SessionTopic';
import { useI18n } from '../i18n/useI18n';

type PracticeHeaderProps = {
  sessions: ConversationSummary[];
  conversation: Conversation | null;
  status: string;
  busy: boolean;
  audioBusy: boolean;
  pending: boolean;
  recording: boolean;
  /** Chưa có chủ đề hôm nay thì không tạo được buổi mới. */
  topicReady: boolean;
  onCreate: () => void;
  onReload: () => void;
  onOpenSession: (id: string) => void;
};

/** Tiêu đề, nút thao tác buổi học và bộ chọn buổi cũ. */
export function PracticeHeader({
  sessions, conversation, status, busy, audioBusy, pending, recording, topicReady, onCreate, onReload, onOpenSession,
}: PracticeHeaderProps) {
  const { t, formatDate } = useI18n();
  const actionDisabled = busy || pending || recording || audioBusy || !topicReady;
  const selectDisabled = busy || pending || recording || audioBusy;
  return (
    <>
      <div className="practice-head">
        <div>
          <p className="eyebrow">{t('practice.eyebrow')}</p>
          <h1 id="conversation-title">{t('practice.title')}</h1>
        </div>
        <div className="practice-actions">
          <button type="button" className="button button-primary button-compact" disabled={actionDisabled} onClick={onCreate}>
            <MicIcon />
            {t('practice.new')}
          </button>
          <button type="button" className="button button-ghost button-compact" disabled={busy || recording || audioBusy} onClick={onReload}>
            {t('practice.reload')}
          </button>
        </div>
      </div>

      <p className="practice-note">{t('practice.note')}</p>

      {conversation && (
        <p className="practice-topic">
          <span className="eyebrow">{t('practice.topicLabel')}</span>
          <SessionTopic topicId={conversation.topic} topicTitle={conversation.topicTitle} />
        </p>
      )}

      {sessions.length > 0 && (
        <label className="session-select">
          <span>{t('practice.sessionLabel')}</span>
          <span className="select-wrap">
            <HistoryIcon className="select-icon" />
            <select aria-label={t('practice.sessionLabel')} value={conversation?.id ?? ''} disabled={selectDisabled}
              onChange={(event) => onOpenSession(event.target.value)}>
              {sessions.map((session, index) => <option key={session.id} value={session.id}>
                {t('practice.sessionOption', { number: sessions.length - index, date: formatDate(session.createdAt) })}
              </option>)}
            </select>
          </span>
        </label>
      )}

      <p className="practice-status" role="status" aria-live="polite">
        {status}
      </p>
    </>
  );
}
