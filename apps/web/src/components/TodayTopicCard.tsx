import type { Topic } from '@companion/shared';
import { MicIcon } from './icons';
import { useI18n } from '../i18n/useI18n';

type TodayTopicCardProps = {
  topic: Topic | null;
  state: 'loading' | 'ready' | 'error';
  starting: boolean;
  startFailed: boolean;
  onStart: () => void;
  onChange: () => void;
  onReload: () => void;
};

/** Thẻ "chủ đề hôm nay": gợi ý do backend chọn, đổi được trước khi bắt đầu buổi. */
export function TodayTopicCard({ topic, state, starting, startFailed, onStart, onChange, onReload }: TodayTopicCardProps) {
  const { t } = useI18n();
  return (
    <section className="hero-card" aria-label={t('home.topicPill')}>
      <span className="pill">{t('home.topicPill')}</span>

      {state === 'loading' && <p className="muted" role="status">{t('home.topicLoading')}</p>}

      {state === 'error' && (
        <div className="empty-state">
          <p>{t('home.topicError')}</p>
          <button type="button" className="button button-secondary" onClick={onReload}>{t('common.retry')}</button>
        </div>
      )}

      {topic && (
        <>
          <div className="topic-summary" aria-live="polite">
            <h2 lang="en">{topic.title}</h2>
            <p lang="en">{topic.description}</p>
          </div>
          <div className="hero-actions">
            <button type="button" className="button button-primary" disabled={starting} onClick={onStart}>
              <MicIcon />
              {starting ? t('topic.starting') : t('topic.start')}
            </button>
            <button type="button" className="button button-secondary" disabled={starting} onClick={onChange}>
              {t('topic.change')}
            </button>
          </div>
          {startFailed && <p className="form-alert" role="alert">{t('topic.startError')}</p>}
        </>
      )}
    </section>
  );
}
