import { useEffect } from 'react';
import { useI18n } from '../i18n/useI18n';
import { trapDialogFocus } from './dialogFocus';

type NewSessionConfirmProps = {
  open: boolean;
  onCancel: () => void;
  onConfirm: () => void;
};

/**
 * Hộp xác nhận tạo buổi mới khi buổi đang mở đã có lượt hoặc bản nháp (CHAKRA-144).
 * Nói rõ buổi cũ vẫn mở trong danh sách; hủy không gọi API và không xóa bản nháp.
 */
export function NewSessionConfirm({ open, onCancel, onConfirm }: NewSessionConfirmProps) {
  const { t } = useI18n();
  useEffect(() => {
    if (!open) return;
    const close = (event: KeyboardEvent) => { if (event.key === 'Escape') onCancel(); };
    document.addEventListener('keydown', close);
    return () => document.removeEventListener('keydown', close);
  }, [open, onCancel]);
  if (!open) return null;
  return (
    <div className="end-confirm-backdrop">
      <div className="end-confirm" role="dialog" aria-modal="true" aria-labelledby="new-session-title"
        onKeyDown={trapDialogFocus}>
        <h2 id="new-session-title">{t('practice.newConfirmTitle')}</h2>
        <p>{t('practice.newConfirm')}</p>
        <div className="end-confirm-actions">
          <button type="button" className="button button-ghost button-compact" autoFocus onClick={onCancel}>
            {t('practice.endCancel')}
          </button>
          <button type="button" className="button button-primary button-compact" onClick={onConfirm}>
            {t('practice.newConfirmAction')}
          </button>
        </div>
      </div>
    </div>
  );
}
