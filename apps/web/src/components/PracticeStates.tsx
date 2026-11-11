import { MicIcon, WifiOffIcon } from './icons';
import { useI18n } from '../i18n/useI18n';
import type { TranslationKey } from '../i18n/dictionary';

/** Cảnh báo thao tác của màn luyện tập; tình trạng ngoại tuyến có băng riêng ở đầu màn. */
export function PracticeAlerts({ message }: { message: TranslationKey | null }) {
  const { t } = useI18n();
  if (!message) return null;
  return <p className="form-alert" role="alert">{t(message)}</p>;
}

/** Băng ngoại tuyến đầu màn: nêu rõ hội thoại vẫn đọc được nhưng chưa gửi được câu trả lời. */
export function PracticeOfflineBanner() {
  const { t } = useI18n();
  return (
    <div className="app-notice practice-offline" role="status" aria-live="polite">
      <WifiOffIcon className="app-notice-icon" />
      <span className="app-notice-text">{t('practice.offlineBanner')}</span>
    </div>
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
