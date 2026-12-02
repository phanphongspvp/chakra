import type { ConversationDurationMinutes, Topic } from '@companion/shared';
import { conversationDurations } from '@companion/shared';
import { MicIcon } from './icons';
import { useI18n } from '../i18n/useI18n';

type TodayTopicCardProps = {
  topic: Topic | null;
  state: 'loading' | 'ready' | 'error';
  starting: boolean;
  startFailed: boolean;
  /** Thời lượng mục tiêu đang chọn; mặc định 5 phút từ Trang chủ. */
  durationMinutes: ConversationDurationMinutes;
  /** Thẻ không tự giữ lựa chọn: người học đổi trước khi bắt đầu, buổi mới dùng lại lựa chọn đó. */
  onDurationChange: (value: ConversationDurationMinutes) => void;
  onStart: (durationMinutes: ConversationDurationMinutes) => void;
  onChange: () => void;
  onReload: () => void;
};

/** Thẻ "chủ đề hôm nay": gợi ý do backend chọn, đổi được trước khi bắt đầu buổi. */
export function TodayTopicCard({
  topic, state, starting, startFailed, durationMinutes, onDurationChange, onStart, onChange, onReload,
}: TodayTopicCardProps) {
  const { t } = useI18n();
  return (
    <section className="topic-card" aria-label={t('home.topicPill')}>
      <div className="topic-card-head">
        <span>{t('home.topicPill')}</span>
        {/* Trình độ lấy từ chủ đề thật, không mặc định theo một cấp cố định. */}
        {topic && <span>{t('home.topicLevel', { level: topic.level })}</span>}
      </div>

      {state === 'loading' && <p className="topic-card-state" role="status">{t('home.topicLoading')}</p>}

      {state === 'error' && (
        <div className="topic-card-state">
          <p>{t('home.topicError')}</p>
          <button type="button" className="button button-secondary button-compact" onClick={onReload}>{t('common.retry')}</button>
        </div>
      )}

      {topic && (
        <>
          <div className="topic-summary" aria-live="polite">
            <h2 lang="en">{topic.title}</h2>
            <p lang="en">{topic.description}</p>
          </div>
          <fieldset className="topic-duration">
            <legend>{t('topic.duration')}</legend>
            <div className="topic-duration-options">
              {conversationDurations.map((minutes) => (
                <label key={minutes} className="topic-duration-option">
                  <input type="radio" name="practice-duration" value={minutes}
                    checked={durationMinutes === minutes} disabled={starting}
                    onChange={() => onDurationChange(minutes)} />
                  <span>{t('topic.durationOption', { minutes })}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <div className="topic-actions">
            <button type="button" className="button button-primary topic-start-button" disabled={starting} onClick={() => onStart(durationMinutes)}>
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
