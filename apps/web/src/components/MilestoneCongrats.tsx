import { milestoneTextKeys, type MilestoneId } from '../lib/milestones';
import { useI18n } from '../i18n/useI18n';
import { CheckCircleIcon } from './icons';

type MilestoneCongratsProps = {
  milestone: MilestoneId;
  onDismiss: () => void;
};

/**
 * Lời chúc ngắn khi vừa đạt mốc luyện tập (blueprint 3.2). Một mốc tại một thời điểm;
 * không tự lấy focus, đọc được bằng trình đọc màn hình và đóng được bằng bàn phím.
 */
export function MilestoneCongrats({ milestone, onDismiss }: MilestoneCongratsProps) {
  const { t } = useI18n();
  const keys = milestoneTextKeys[milestone];
  return (
    <div className="milestone-congrats">
      <CheckCircleIcon className="milestone-congrats-icon" />
      <div className="milestone-congrats-copy" role="status" aria-live="polite">
        <p className="milestone-congrats-title">{t('milestone.congratsTitle', { label: t(keys.label) })}</p>
        <p className="milestone-congrats-body">{t(keys.message)}</p>
      </div>
      <button type="button" className="button button-ghost button-compact milestone-dismiss"
        aria-label={t('milestone.dismiss')} onClick={onDismiss}>
        {t('milestone.dismissShort')}
      </button>
    </div>
  );
}
