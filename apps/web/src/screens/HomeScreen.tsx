import { useState } from 'react';
import type { ConversationDurationMinutes, Topic } from '@companion/shared';
import { SessionTopic } from '../components/SessionTopic';
import { TodayTopicCard } from '../components/TodayTopicCard';
import { useConversationList } from '../hooks/useConversationList';
import { useI18n } from '../i18n/useI18n';

type HomeScreenProps = {
  username: string;
  topic: Topic | null;
  topicState: 'loading' | 'ready' | 'error';
  durationMinutes: ConversationDurationMinutes;
  onRotateTopic: () => void;
  onReloadTopic: () => void;
  onDurationChange: (value: ConversationDurationMinutes) => void;
  onStartPractice: (topicId: string, durationMinutes: ConversationDurationMinutes) => Promise<void>;
  onOpenSession: (id: string, number: number) => void;
};

export function HomeScreen({
  username, topic, topicState, durationMinutes, onRotateTopic, onReloadTopic, onDurationChange, onStartPractice, onOpenSession,
}: HomeScreenProps) {
  const { t, formatDay } = useI18n();
  const { items, total, state, reload } = useConversationList({ limit: 3 });
  const [starting, setStarting] = useState(false);
  const [startFailed, setStartFailed] = useState(false);

  async function start() {
    if (!topic || starting) return;
    setStarting(true);
    setStartFailed(false);
    try {
      await onStartPractice(topic.id, durationMinutes);
    } catch {
      setStartFailed(true);
    } finally {
      setStarting(false);
    }
  }

  return (
    <div className="screen home-screen">
      <div className="home-layout">
        <section className="home-main" aria-labelledby="home-title">
          <h1 className="home-title" id="home-title">{t('home.greeting', { name: username })}</h1>
          <p className="home-lede">{t('home.lede')}</p>
          <TodayTopicCard topic={topic} state={topicState} starting={starting} startFailed={startFailed}
            durationMinutes={durationMinutes} onDurationChange={onDurationChange}
            onStart={() => { void start(); }} onChange={onRotateTopic} onReload={onReloadTopic} />
        </section>

        <section className="home-recent" aria-labelledby="recent-title">
          <div className="home-recent-head">
            <h2 id="recent-title">{t('home.recent')}</h2>
            {state === 'ready' && total > 0 && (
              <p className="home-recent-count">
                {t(total === 1 ? 'home.recentCountOne' : 'home.recentCountMany', { count: total })}
              </p>
            )}
          </div>

          {state === 'loading' && <p className="muted" role="status">{t('home.loading')}</p>}

          {state === 'error' && (
            <div className="home-state home-state-error">
              <p className="home-state-body" role="alert">
                <strong>{t('home.loadErrorTitle')}</strong> {t('home.loadError')}
              </p>
              <button type="button" className="button button-secondary button-compact" onClick={reload}>{t('common.retry')}</button>
            </div>
          )}

          {state === 'ready' && items.length === 0 && (
            <div className="home-state">
              <h3 className="home-state-title">{t('home.emptyTitle')}</h3>
              <p className="home-state-body">{t('home.empty')}</p>
              <button type="button" className="button button-primary" disabled={!topic || starting} onClick={() => { void start(); }}>
                {t('home.emptyAction')}
              </button>
            </div>
          )}

          {state === 'ready' && items.length > 0 && (
            <ul className="recent-list">
              {items.slice(0, 3).map((item, index) => {
                const number = total - index;
                return (
                  <li key={item.id} className="recent-row">
                    <span className="recent-copy">
                      <SessionTopic className="recent-title" topicId={item.topic} topicTitle={item.topicTitle} />
                      <span className="recent-meta">{t('home.sessionMeta', { number, date: formatDay(item.createdAt) })}</span>
                    </span>
                    <button type="button" className="button button-secondary recent-open"
                      aria-label={t('home.openSession', { number })} onClick={() => onOpenSession(item.id, number)}>
                      {t('home.open')}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
