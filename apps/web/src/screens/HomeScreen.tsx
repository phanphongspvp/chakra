import { useState } from 'react';
import type { Topic } from '@companion/shared';
import { ArrowRightIcon, HistoryIcon } from '../components/icons';
import { SessionTopic } from '../components/SessionTopic';
import { TodayTopicCard } from '../components/TodayTopicCard';
import { useConversationList } from '../hooks/useConversationList';
import { useI18n } from '../i18n/useI18n';

type HomeScreenProps = {
  username: string;
  topic: Topic | null;
  topicState: 'loading' | 'ready' | 'error';
  onRotateTopic: () => void;
  onReloadTopic: () => void;
  onStartPractice: (topicId: string) => Promise<void>;
  onOpenSession: (id: string, number: number) => void;
};

export function HomeScreen({ username, topic, topicState, onRotateTopic, onReloadTopic, onStartPractice, onOpenSession }: HomeScreenProps) {
  const { t, formatDate } = useI18n();
  const { items, total, state, reload } = useConversationList({ limit: 3 });
  const [starting, setStarting] = useState(false);
  const [startFailed, setStartFailed] = useState(false);

  async function start() {
    if (!topic || starting) return;
    setStarting(true);
    setStartFailed(false);
    try {
      await onStartPractice(topic.id);
    } catch {
      setStartFailed(true);
    } finally {
      setStarting(false);
    }
  }

  return (
    <div className="screen">
      <section className="screen-heading">
        <p className="eyebrow">{t('home.eyebrow')}</p>
        <h1>{t('home.greeting', { name: username })}</h1>
        <p className="lede">{t('home.lede')}</p>
      </section>

      <TodayTopicCard topic={topic} state={topicState} starting={starting} startFailed={startFailed}
        onStart={() => { void start(); }} onChange={onRotateTopic} onReload={onReloadTopic} />

      <section className="section" aria-labelledby="recent-title">
        <div className="section-heading">
          <h2 id="recent-title">{t('home.recent')}</h2>
          {state === 'ready' && total > 0 && (
            <span className="meta">
              {t(total === 1 ? 'session.countOne' : 'session.countMany', { count: total })}
            </span>
          )}
        </div>

        {state === 'loading' && <p className="muted" role="status">{t('home.loading')}</p>}

        {state === 'error' && (
          <div className="empty-state">
            <p>{t('home.loadError')}</p>
            <button type="button" className="button button-secondary" onClick={reload}>{t('common.retry')}</button>
          </div>
        )}

        {state === 'ready' && items.length === 0 && (
          <div className="empty-state">
            <HistoryIcon className="empty-icon" />
            <p>{t('home.empty')}</p>
            <button type="button" className="button button-secondary" disabled={!topic || starting} onClick={() => { void start(); }}>
              {t('home.emptyAction')}
            </button>
          </div>
        )}

        {state === 'ready' && items.length > 0 && (
          <ul className="session-list">
            {items.slice(0, 3).map((item, index) => (
              <li key={item.id} className="session-card">
                <span className="session-icon" aria-hidden="true"><HistoryIcon /></span>
                <span className="session-copy">
                  <span className="session-title">{t('session.number', { number: total - index })}</span>
                  <SessionTopic topicId={item.topic} topicTitle={item.topicTitle} />
                  <span className="meta">{formatDate(item.createdAt)}</span>
                </span>
                <button type="button" className="button button-ghost button-compact" onClick={() => onOpenSession(item.id, total - index)}>
                  {t('home.open')}
                  <ArrowRightIcon />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
