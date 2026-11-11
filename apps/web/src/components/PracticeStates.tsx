import { MicIcon } from './icons';
import { useI18n } from '../i18n/useI18n';
import type { TranslationKey } from '../i18n/dictionary';

/** Cảnh báo của màn luyện tập: lỗi thao tác và tình trạng ngoại tuyến. */
export function PracticeAlerts({ message, online }: { message: TranslationKey | null; online: boolean }) {
  const { t } = useI18n();
  return (
    <>
      {message && <p className="form-alert" role="alert">{t(message)}</p>}
      {!online && message !== 'practice.offline' && <p className="form-alert" role="status">{t('practice.offline')}</p>}
    </>
  );
}

/** Trạng thái đang tải buổi đầu tiên khi chưa có hội thoại nào. */
export function PracticeIdleState() {
  const { t } = useI18n();
  return (
    <div className="practice-state" role="status" aria-busy="true">
      <span className="empty-icon-wrap"><MicIcon /></span>
      <p>{t('practice.loading')}</p>
    </div>
  );
}
