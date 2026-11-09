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
      {!online && <p className="app-notice" role="status">{t('pwa.offline')}</p>}
      {updateAvailable && (
        <div className="app-notice app-notice-update" role="status">
          <span>{t('pwa.updateAvailable')}</span>
          <button type="button" className="button button-secondary button-compact" onClick={onReload}>
            {t('pwa.reload')}
          </button>
        </div>
      )}
    </div>
  );
}
