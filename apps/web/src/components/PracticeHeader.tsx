import { topicById, type Conversation, type ConversationListItem } from '@companion/shared';
import { PlusIcon, RetryIcon } from './icons';
import { SessionPicker } from './SessionPicker';
import { useI18n } from '../i18n/useI18n';

function actionsBusy(busy: boolean, pending: boolean, recording: boolean, audioBusy: boolean, ending: boolean) {
  return busy || pending || recording || audioBusy || ending;
}

type Translate = ReturnType<typeof useI18n>['t'];

function metaLine(conversation: Conversation | null, number: number | undefined, status: string,
  formatDay: (value: string) => string, t: Translate) {
  if (!conversation || !number) return status;
  return t('practice.meta', { number, date: formatDay(conversation.createdAt), status });
}

function topicTitle(conversation: Conversation | null, fallback: string, t: Translate) {
  if (!conversation) return fallback;
  return conversation.topicTitle ?? topicById(conversation.topic)?.title ?? t('session.noTopic');
}

type PracticeHeaderProps = {
  sessions: Array<ConversationListItem & { number: number }>;
  conversation: Conversation | null;
  status: string;
  /** `feedback`: chế độ xem nhận xét cuối buổi, chỉ có meta và tiêu đề. */
  mode: 'practice' | 'feedback';
  /** `desktop`: hàng tiêu đề và hai nút pill, không có chip chọn buổi vì danh sách nằm bên trái. */
  variant?: 'mobile' | 'desktop';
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

type ControlsProps = {
  disabled: boolean;
  topicReady: boolean;
  ended: boolean;
  hasConversation: boolean;
  onCreate: () => void;
  onReload: () => void;
  onEnd: () => void;
};

function DesktopControls({ disabled, topicReady, ended, hasConversation, onCreate, onReload, onEnd }: ControlsProps) {
  const { t } = useI18n();
  return (
    <div className="practice-controls-actions">
      <button type="button" className="button button-secondary button-compact"
        disabled={disabled || !topicReady} onClick={onCreate}>
        {t('practice.new')}
      </button>
      <button type="button" className="practice-icon-button" aria-label={t('practice.reload')}
        disabled={disabled} onClick={onReload}>
        <RetryIcon />
      </button>
      {hasConversation && !ended && (
        <button type="button" className="button button-secondary button-compact" disabled={disabled} onClick={onEnd}>
          {t('practice.endShort')}
        </button>
      )}
    </div>
  );
}

type MobileControlsProps = ControlsProps & {
  sessions: Array<ConversationListItem & { number: number }>;
  conversation: Conversation | null;
  number: number | undefined;
  onOpenSession: (id: string) => void;
};

function MobileControls({
  sessions, conversation, number, disabled, topicReady, ended, hasConversation, onCreate, onReload, onOpenSession, onEnd,
}: MobileControlsProps) {
  const { t } = useI18n();
  return (
    <div className="practice-controls">
      <SessionPicker sessions={sessions} currentId={conversation?.id ?? null} currentNumber={number ?? null}
        disabled={disabled} onOpenSession={onOpenSession} />
      <div className="practice-controls-actions">
        <button type="button" className="practice-icon-button" aria-label={t('practice.new')}
          disabled={disabled || !topicReady} onClick={onCreate}>
          <PlusIcon />
        </button>
        <button type="button" className="practice-icon-button" aria-label={t('practice.reload')}
          disabled={disabled} onClick={onReload}>
          <RetryIcon />
        </button>
        {hasConversation && !ended && (
          <button type="button" className="button button-secondary button-compact" aria-label={t('practice.end')}
            disabled={disabled} onClick={onEnd}>
            {t('practice.endShort')}
          </button>
        )}
      </div>
    </div>
  );
}

/**
 * Đầu màn luyện tập: dòng meta Buổi · ngày · trạng thái, tiêu đề chủ đề thật của buổi,
 * bộ chọn buổi và các nút tạo buổi, tải lại, kết thúc. Phần này không cuộn cùng hội thoại.
 * Ở chế độ nhận xét, đầu màn chỉ còn meta và tiêu đề màn nhận xét.
 */
export function PracticeHeader({
  sessions, conversation, status, mode, variant = 'mobile', busy, audioBusy, pending, recording, ended, ending, topicReady,
  onCreate, onReload, onOpenSession, onEnd,
}: PracticeHeaderProps) {
  const { t, formatDay } = useI18n();
  const anyActionBusy = actionsBusy(busy, pending, recording, audioBusy, ending);
  const number = conversation ? sessions.find((session) => session.id === conversation.id)?.number : undefined;
  const feedback = mode === 'feedback';
  const title = feedback ? t('feedback.screenTitle') : topicTitle(conversation, t('practice.title'), t);
  const heading = (
    <h1 id="conversation-title" lang={conversation && !feedback ? 'en' : undefined}
      tabIndex={feedback ? -1 : undefined}>{title}</h1>
  );
  const controls = {
    disabled: anyActionBusy, topicReady, ended, hasConversation: conversation !== null,
    onCreate, onReload, onEnd,
  };

  return (
    <header className={`practice-head${variant === 'desktop' ? ' practice-head-desktop' : ''}`}>
      <p className="practice-meta" role="status" aria-live="polite">
        {metaLine(conversation, number, status, formatDay, t)}
      </p>

      {feedback && heading}

      {!feedback && variant === 'desktop' && (
        <div className="practice-head-main">
          {heading}
          <DesktopControls {...controls} />
        </div>
      )}

      {!feedback && variant !== 'desktop' && (
        <>
          {heading}
          <MobileControls {...controls} sessions={sessions} conversation={conversation} number={number}
            onOpenSession={onOpenSession} />
        </>
      )}
    </header>
  );
}
