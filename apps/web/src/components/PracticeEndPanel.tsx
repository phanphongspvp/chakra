import { useEffect, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { useI18n } from '../i18n/useI18n';

function trapDialogFocus(event: ReactKeyboardEvent<HTMLDivElement>) {
  if (event.key !== 'Tab') return;
  const buttons = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('button'));
  const first = buttons[0];
  const last = buttons.at(-1);
  if (!first || !last) return;
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
}

type PracticeEndPanelProps = {
  confirmEnd: boolean;
  onCancel: () => void;
  onConfirm: () => void;
};

/** Hộp xác nhận kết thúc buổi; nhận xét cuối buổi có chế độ xem riêng trong màn Luyện tập. */
export function PracticeEndPanel({ confirmEnd, onCancel, onConfirm }: PracticeEndPanelProps) {
  const { t } = useI18n();
  useEffect(() => {
    if (!confirmEnd) return;
    const close = (event: KeyboardEvent) => { if (event.key === 'Escape') onCancel(); };
    document.addEventListener('keydown', close);
    return () => document.removeEventListener('keydown', close);
  }, [confirmEnd, onCancel]);
  if (!confirmEnd) return null;
  return (
    <div className="end-confirm-backdrop">
      <div className="end-confirm" role="dialog" aria-modal="true" aria-labelledby="end-confirm-title"
        onKeyDown={trapDialogFocus}>
        <h2 id="end-confirm-title">{t('practice.end')}</h2>
        <p>{t('practice.endConfirm')}</p>
        <div className="end-confirm-actions">
          <button type="button" className="button button-ghost button-compact" autoFocus onClick={onCancel}>
            {t('practice.endCancel')}
          </button>
          <button type="button" className="button button-primary button-compact" onClick={onConfirm}>
            {t('practice.endConfirmAction')}
          </button>
        </div>
      </div>
    </div>
  );
}
