import { useI18n } from '../i18n/useI18n';

type ComebackCardProps = {
  offer: { id: string; title: string } | null;
  starting: boolean;
  startFailed: boolean;
  onStart: () => void;
  onSkip: () => void;
};

/**
 * Thẻ quay lại sau thời gian nghỉ (blueprint 3.1): lời mời nhẹ, không streak,
 * không số ngày, không phạt. Bỏ qua chỉ ẩn thẻ trong ngày trên trình duyệt.
 */
export function ComebackCard({ offer, starting, startFailed, onStart, onSkip }: ComebackCardProps) {
  const { t } = useI18n();
  if (!offer) return null;
  return (
    <section className="comeback-card" aria-label={t('comeback.title')}>
      <div className="comeback-copy">
        <h2 className="comeback-title">{t('comeback.title')}</h2>
        <p className="comeback-body">{t('comeback.body')}</p>
        <p className="comeback-topic">
          <span>{t('comeback.topicLabel')}</span>{' '}
          <span lang="en">{offer.title}</span>
        </p>
      </div>
      <div className="comeback-actions">
        <button type="button" className="button button-primary" disabled={starting} onClick={onStart}>
          {starting ? t('comeback.starting') : t('comeback.start')}
        </button>
        <button type="button" className="button button-secondary" disabled={starting} onClick={onSkip}>
          {t('comeback.skip')}
        </button>
      </div>
      {startFailed && <p className="form-alert" role="alert">{t('comeback.startError')}</p>}
    </section>
  );
}
