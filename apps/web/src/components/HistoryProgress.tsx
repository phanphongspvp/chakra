import { useEffect, useState } from 'react';
import type { PracticeProgress } from '@companion/shared';
import { milestoneTextKeys, reachedMilestones } from '../lib/milestones';
import { CheckCircleIcon, SpinnerIcon } from './icons';
import { fetchProgress } from '../lib/conversations';
import { useI18n } from '../i18n/useI18n';

/**
 * Khung số liệu luyện tập từ dữ liệu thật: số buổi đã kết thúc, tổng lượt,
 * số ngày luyện và lần gần nhất. Không phải điểm CEFR hay kết luận trình độ.
 */
export function HistoryProgress() {
  const { t, formatDay } = useI18n();
  const [progress, setProgress] = useState<PracticeProgress | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setState('loading');
    void fetchProgress(controller.signal).then((value) => {
      if (!controller.signal.aborted) {
        setProgress(value);
        setState('ready');
      }
    }).catch(() => {
      if (!controller.signal.aborted) setState('error');
    });
    return () => controller.abort();
  }, [attempt]);

  if (state === 'loading') {
    return (
      <p className="history-state" role="status">
        <SpinnerIcon className="history-spinner" />
        {t('progress.loading')}
      </p>
    );
  }

  if (state === 'error' || !progress) {
    return (
      <div className="history-state history-state-error" role="alert">
        <p>{t('progress.loadError')}</p>
        <button type="button" className="button button-secondary button-compact" onClick={() => setAttempt((value) => value + 1)}>
          {t('common.retry')}
        </button>
      </div>
    );
  }

  const reached = reachedMilestones(progress);

  return (
    <section className="history-metrics" aria-label={t('progress.title')}>
      <dl className="history-metric-grid">
        <div className="history-metric">
          <dt>{t('progress.endedSessions')}</dt>
          <dd>{progress.endedSessions}</dd>
        </div>
        <div className="history-metric">
          <dt>{t('progress.totalTurns')}</dt>
          <dd>{progress.totalTurns}</dd>
        </div>
        <div className="history-metric">
          <dt>{t('progress.practiceDays')}</dt>
          <dd>{progress.practiceDays}</dd>
        </div>
        <div className="history-metric history-metric-date">
          <dt>{t('progress.lastPracticed')}</dt>
          <dd>{progress.lastPracticedAt ? formatDay(progress.lastPracticedAt) : t('progress.none')}</dd>
        </div>
      </dl>
      <p className="history-metric-note">{t('progress.disclaimer')}</p>
      <section className="history-milestones" aria-labelledby="history-milestones-title">
        <h2 className="history-milestones-title" id="history-milestones-title">{t('milestone.title')}</h2>
        {reached.length === 0
          ? <p className="history-milestones-empty">{t('milestone.none')}</p>
          : (
            <ul className="history-milestone-list" aria-labelledby="history-milestones-title">
              {reached.map((id) => (
                <li key={id} className="history-milestone">
                  <CheckCircleIcon className="history-milestone-icon" />
                  {t(milestoneTextKeys[id].label)}
                </li>
              ))}
            </ul>
          )}
        <p className="history-metric-note">{t('milestone.disclaimer')}</p>
      </section>
    </section>
  );
}
