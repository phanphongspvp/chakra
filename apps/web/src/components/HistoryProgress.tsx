import { useEffect, useState } from 'react';
import type { PracticeProgress } from '@companion/shared';
import { fetchProgress } from '../lib/conversations';
import { useI18n } from '../i18n/useI18n';

/**
 * Khung tiến bộ tối giản từ dữ liệu thật: số buổi đã kết thúc, tổng lượt,
 * số ngày luyện và lần gần nhất. Không phải điểm CEFR hay kết luận trình độ.
 */
export function HistoryProgress() {
  const { t, formatDate } = useI18n();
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
    return <p className="muted" role="status">{t('progress.loading')}</p>;
  }

  if (state === 'error' || !progress) {
    return (
      <div className="progress-error">
        <p className="muted">{t('progress.loadError')}</p>
        <button type="button" className="button button-secondary button-compact" onClick={() => setAttempt((value) => value + 1)}>
          {t('common.retry')}
        </button>
      </div>
    );
  }

  return (
    <section className="progress-card" aria-labelledby="progress-title">
      <div className="progress-heading">
        <p className="eyebrow">{t('progress.eyebrow')}</p>
        <h2 id="progress-title">{t('progress.title')}</h2>
      </div>
      <dl className="progress-grid">
        <div className="progress-metric">
          <dt>{t('progress.endedSessions')}</dt>
          <dd>{progress.endedSessions}</dd>
        </div>
        <div className="progress-metric">
          <dt>{t('progress.totalTurns')}</dt>
          <dd>{progress.totalTurns}</dd>
        </div>
        <div className="progress-metric">
          <dt>{t('progress.practiceDays')}</dt>
          <dd>{progress.practiceDays}</dd>
        </div>
        <div className="progress-metric">
          <dt>{t('progress.lastPracticed')}</dt>
          <dd>{progress.lastPracticedAt ? formatDate(progress.lastPracticedAt) : t('progress.none')}</dd>
        </div>
      </dl>
      <p className="meta">{t('progress.disclaimer')}</p>
    </section>
  );
}
