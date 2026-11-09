import type { Conversation, ConversationListItem } from '@companion/shared';
import { HistoryIcon, MicIcon } from './icons';
import { SessionTopic } from './SessionTopic';
import { useI18n } from '../i18n/useI18n';

function actionsBusy(busy: boolean, pending: boolean, recording: boolean, audioBusy: boolean, ending: boolean) {
  return busy || pending || recording || audioBusy || ending;
}

type PracticeHeaderProps = {
  sessions: Array<ConversationListItem & { number: number }>;
  conversation: Conversation | null;
  status: string;
  busy: boolean;
  audioBusy: boolean;
  pending: boolean;
  recording: boolean;
  /** Buổi đã kết thúc thì chỉ xem, không gửi thêm. */
  ended: boolean;
  ending: boolean;
  /** Chưa có chủ đề hôm nay thì không tạo được buổi mới. */
  topicReady: boolean;
  onCreate: () => void;
  onReload: () => void;
  onOpenSession: (id: string) => void;
  onEnd: () => void;
};

/** Tiêu đề, nút thao tác buổi học và bộ chọn buổi cũ. */
export function PracticeHeader({
  sessions, conversation, status, busy, audioBusy, pending, recording, ended, ending, topicReady,
  onCreate, onReload, onOpenSession, onEnd,
}: PracticeHeaderProps) {
  const { t, formatDate } = useI18n();
  const anyActionBusy = actionsBusy(busy, pending, recording, audioBusy, ending);
  const actionDisabled = anyActionBusy || !topicReady;
  const selectDisabled = anyActionBusy;
  const showEnd = conversation !== null && !ended;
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
          <button type="button" className="button button-ghost button-compact"
            disabled={actionsBusy(busy, false, recording, audioBusy, ending)} onClick={onReload}>
            {t('practice.reload')}
          </button>
          {showEnd && (
            <button type="button" className="button button-secondary button-compact"
              disabled={anyActionBusy} onClick={onEnd}>
              {t('practice.end')}
            </button>
          )}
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
              {sessions.map((session) => <option key={session.id} value={session.id}>
                {t('practice.sessionOption', { number: session.number, date: formatDate(session.createdAt) })}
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
