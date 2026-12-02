import { HistoryIcon, MicIcon } from '../components/icons';
import { HistoryProgress } from '../components/HistoryProgress';
import { SessionTopic } from '../components/SessionTopic';
import { useConversationList } from '../hooks/useConversationList';
import { useI18n } from '../i18n/useI18n';
import type { TranslationKey } from '../i18n/dictionary';
import type { ConversationListItem } from '@companion/shared';

type HistoryScreenProps = {
  onOpenSession: (id: string, number: number) => void;
  onStartPractice: () => void;
};

function feedbackLabel(item: ConversationListItem): TranslationKey {
  switch (item.feedbackStatus) {
    case 'pending': return 'history.feedbackPending';
    case 'done': return 'history.feedbackDone';
    case 'failed': return 'history.feedbackFailed';
    case 'unknown': return 'history.feedbackUnknown';
    default: return 'history.feedbackNone';
  }
}

function HistoryNextCard({
  items, total, onOpenSession, onStartPractice,
}: {
  items: ConversationListItem[];
  total: number;
  onOpenSession: (id: string, number: number) => void;
  onStartPractice: () => void;
}) {
  const { t } = useI18n();
  const openIndex = items.findIndex((item) => !item.endedAt);
  const openItem = openIndex >= 0 ? items[openIndex] : undefined;
  const feedbackIndex = items.findIndex((item) => item.feedbackStatus === 'done');
  const feedbackItem = feedbackIndex >= 0 ? items[feedbackIndex] : undefined;

  if (openItem) {
    return (
      <section className="history-next-card" aria-label={t('history.nextLabel')}>
        <p className="history-next-label">{t('history.nextLabel')}</p>
        <h2 className="history-next-title">{t('history.nextResumeTitle')}</h2>
        <p className="history-next-body">{t('history.nextResumeBody')}</p>
        <div className="history-next-actions">
          <button type="button" className="button button-primary button-compact"
            onClick={() => onOpenSession(openItem.id, total - openIndex)}>
            <MicIcon />
            {t('history.nextResumeAction')}
          </button>
        </div>
      </section>
    );
  }

  if (feedbackItem) {
    return (
      <section className="history-next-card" aria-label={t('history.nextLabel')}>
        <p className="history-next-label">{t('history.nextLabel')}</p>
        <h2 className="history-next-title">{t('history.nextReviewTitle')}</h2>
        <p className="history-next-body">{t('history.nextReviewBody')}</p>
        <div className="history-next-actions">
          <button type="button" className="button button-primary button-compact"
            onClick={() => onOpenSession(feedbackItem.id, total - feedbackIndex)}>
            {t('history.nextReviewAction')}
          </button>
          <button type="button" className="button button-secondary button-compact" onClick={onStartPractice}>
            <MicIcon />
            {t('history.start')}
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className="history-next-card" aria-label={t('history.nextLabel')}>
      <p className="history-next-label">{t('history.nextLabel')}</p>
      <h2 className="history-next-title">{t('history.nextStartTitle')}</h2>
      <p className="history-next-body">{t('history.nextStartBody')}</p>
      <div className="history-next-actions">
        <button type="button" className="button button-primary button-compact" onClick={onStartPractice}>
          <MicIcon />
          {t('history.start')}
        </button>
      </div>
    </section>
  );
}

export function HistoryScreen({ onOpenSession, onStartPractice }: HistoryScreenProps) {
  const { t, formatDay } = useI18n();
  const { items, total, state, nextCursor, loadingMore, loadMoreError, loadMore, reload } = useConversationList();

  return (
    <div className="screen history-screen">
      <h1 className="history-title">{t('history.title')}</h1>

      <HistoryProgress />

      {state === 'ready' && total > 0 && (
        <HistoryNextCard items={items} total={total} onOpenSession={onOpenSession} onStartPractice={onStartPractice} />
      )}

      {state === 'loading' && <p className="history-state" role="status">{t('history.loading')}</p>}

      {state === 'error' && (
        <div className="history-state history-state-error" role="alert">
          <p>{t('history.loadError')}</p>
          <button type="button" className="button button-secondary button-compact" onClick={reload}>{t('common.retry')}</button>
        </div>
      )}

      {state === 'ready' && total === 0 && (
        <div className="empty-state empty-state-large">
          <span className="empty-icon-wrap" aria-hidden="true"><HistoryIcon /></span>
          <h2>{t('history.emptyTitle')}</h2>
          <p>{t('history.emptyBody')}</p>
          <button type="button" className="button button-primary" onClick={onStartPractice}>
            <MicIcon />
            {t('history.start')}
          </button>
        </div>
      )}

      {state === 'ready' && total > 0 && (
        <>
          <ol className="history-list" aria-label={t('history.listLabel')}>
            {items.map((item, index) => {
              const number = total - index;
              const ended = item.endedAt ? t('history.ended') : t('history.inProgress');
              const hasFeedback = item.feedbackStatus === 'done';
              return (
                <li key={item.id} className={`history-row${hasFeedback ? ' history-row-has-feedback' : ''}`}>
                  <span className="history-row-copy">
                    <SessionTopic className="history-row-title" topicId={item.topic} topicTitle={item.topicTitle} />
                    <span className="history-row-meta">
                      <span className="history-row-date">{formatDay(item.createdAt)}</span>
                      <span className="history-row-turns">{t('history.turnCount', { count: item.turnCount })}</span>
                      <span className="history-row-status">{ended}</span>
                    </span>
                    <span className={`history-row-feedback${hasFeedback ? ' history-row-feedback-ready' : ''}`}>
                      {t('history.feedbackLine', { status: t(feedbackLabel(item)) })}
                    </span>
                  </span>
                  <button type="button" className="button button-secondary history-open"
                    aria-label={t('history.openSession', { number })} onClick={() => onOpenSession(item.id, number)}>
                    {t('history.open')}
                  </button>
                </li>
              );
            })}
          </ol>
          {loadMoreError && <p className="form-alert" role="alert">{t('history.loadMoreError')}</p>}
          {nextCursor && (
            <div className="history-more">
              <button type="button" className="button button-secondary button-wide" disabled={loadingMore} onClick={loadMore}>
                {loadingMore ? t('history.loadingMore') : t('history.loadMore')}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
