import { ArrowRightIcon, HistoryIcon, MicIcon } from '../components/icons';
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

function feedbackLabel(item: ConversationListItem): TranslationKey | null {
  switch (item.feedbackStatus) {
    case 'pending': return 'history.feedbackPending';
    case 'done': return 'history.feedbackDone';
    case 'failed': return 'history.feedbackFailed';
    case 'unknown': return 'history.feedbackUnknown';
    default: return item.endedAt ? 'history.feedbackNone' : null;
  }
}

export function HistoryScreen({ onOpenSession, onStartPractice }: HistoryScreenProps) {
  const { t, formatDate } = useI18n();
  const { items, total, state, nextCursor, loadingMore, loadMoreError, loadMore, reload } = useConversationList();

  return (
    <div className="screen">
      <section className="screen-heading">
        <p className="eyebrow">{t('history.eyebrow')}</p>
        <h1>{t('history.title')}</h1>
        <p className="lede">{t('history.lede')}</p>
      </section>

      <HistoryProgress />

      {state === 'loading' && <p className="muted" role="status">{t('history.loading')}</p>}

      {state === 'error' && (
        <div className="empty-state">
          <p>{t('history.loadError')}</p>
          <button type="button" className="button button-secondary" onClick={reload}>{t('common.retry')}</button>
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
          <p className="meta" role="status">
            {t(total === 1 ? 'history.countOne' : 'history.countMany', { count: total })}
          </p>
          <ol className="history-list" aria-label={t('history.listLabel')}>
            {items.map((item, index) => {
              const feedbackKey = feedbackLabel(item);
              return (
                <li key={item.id} className="history-card">
                  <div className="history-card-head">
                    <span className="session-icon" aria-hidden="true"><HistoryIcon /></span>
                    <span className="session-copy">
                      <span className="history-card-title">{t('session.number', { number: total - index })}</span>
                      <SessionTopic topicId={item.topic} topicTitle={item.topicTitle} />
                      <span className="meta">
                        {formatDate(item.createdAt)} · {t('history.turnCount', { count: item.turnCount })}
                      </span>
                    </span>
                  </div>
                  <div className="history-card-status">
                    <span className="pill">{item.endedAt ? t('history.ended') : t('history.inProgress')}</span>
                    {feedbackKey && <span className="pill pill-muted">{t(feedbackKey)}</span>}
                  </div>
                  <button type="button" className="button button-secondary button-wide" onClick={() => onOpenSession(item.id, total - index)}>
                    {t('history.open')}
                    <ArrowRightIcon />
                  </button>
                </li>
              );
            })}
          </ol>
          {loadMoreError && <p className="form-alert" role="alert">{t('history.loadMoreError')}</p>}
          {nextCursor && (
            <button type="button" className="button button-secondary button-wide" disabled={loadingMore} onClick={loadMore}>
              {loadingMore ? t('history.loadingMore') : t('history.loadMore')}
            </button>
          )}
        </>
      )}
    </div>
  );
}
