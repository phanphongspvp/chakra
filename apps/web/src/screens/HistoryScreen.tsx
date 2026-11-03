import { ArrowRightIcon, HistoryIcon, MicIcon } from '../components/icons';
import { SessionTopic } from '../components/SessionTopic';
import { useConversationList } from '../hooks/useConversationList';
import { useI18n } from '../i18n/useI18n';

type HistoryScreenProps = {
  onOpenSession: (id: string) => void;
  onStartPractice: () => void;
};

export function HistoryScreen({ onOpenSession, onStartPractice }: HistoryScreenProps) {
  const { t, formatDate } = useI18n();
  const { items, state, reload } = useConversationList();

  return (
    <div className="screen">
      <section className="screen-heading">
        <p className="eyebrow">{t('history.eyebrow')}</p>
        <h1>{t('history.title')}</h1>
        <p className="lede">{t('history.lede')}</p>
      </section>

      {state === 'loading' && <p className="muted" role="status">{t('history.loading')}</p>}

      {state === 'error' && (
        <div className="empty-state">
          <p>{t('history.loadError')}</p>
          <button type="button" className="button button-secondary" onClick={reload}>{t('common.retry')}</button>
        </div>
      )}

      {state === 'ready' && items.length === 0 && (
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

      {state === 'ready' && items.length > 0 && (
        <>
          <p className="meta" role="status">
            {t(items.length === 1 ? 'history.countOne' : 'history.countMany', { count: items.length })}
          </p>
          <ol className="history-list" aria-label={t('history.listLabel')}>
            {items.map((item, index) => (
              <li key={item.id} className="history-card">
                <div className="history-card-head">
                  <span className="session-icon" aria-hidden="true"><HistoryIcon /></span>
                  <span className="session-copy">
                    <span className="history-card-title">{t('session.number', { number: items.length - index })}</span>
                    <SessionTopic topicId={item.topic} topicTitle={item.topicTitle} />
                    <span className="meta">{formatDate(item.createdAt)}</span>
                  </span>
                  <span className="pill">{t('history.saved')}</span>
                </div>
                <button type="button" className="button button-secondary button-wide" onClick={() => onOpenSession(item.id)}>
                  {t('history.open')}
                  <ArrowRightIcon />
                </button>
              </li>
            ))}
          </ol>
        </>
      )}
    </div>
  );
}
