import { RetryIcon, WifiOffIcon } from './icons';
import { useI18n } from '../i18n/useI18n';

type AppNoticesProps = {
  online: boolean;
  updateAvailable: boolean;
  onReload: () => void;
};

/** Thông báo toàn ứng dụng: đang ngoại tuyến hoặc đã có bản mới. */
export function AppNotices({ online, updateAvailable, onReload }: AppNoticesProps) {
  const { t } = useI18n();
  if (online && !updateAvailable) return null;
  return (
    <div className="app-notices">
      {!online && (
        <div className="app-notice app-notice-offline" role="status" aria-live="polite">
          <WifiOffIcon className="app-notice-icon" />
          <span className="app-notice-text">{t('pwa.offline')}</span>
        </div>
      )}
      {updateAvailable && (
        <div className="app-notice app-notice-update" role="status" aria-live="polite">
          <RetryIcon className="app-notice-icon" />
          <span className="app-notice-text">{t('pwa.updateAvailable')}</span>
          <button type="button" className="button button-secondary button-compact" onClick={onReload}>
            {t('pwa.reload')}
          </button>
        </div>
      )}
    </div>
  );
}
