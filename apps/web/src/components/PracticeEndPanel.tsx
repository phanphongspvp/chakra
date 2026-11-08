import { useEffect, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import type { Conversation } from '@companion/shared';
import { ConversationFeedbackCard } from './ConversationFeedbackCard';
import { useI18n } from '../i18n/useI18n';
import type { TranslationKey } from '../i18n/dictionary';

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
  conversation: Conversation | null;
  confirmEnd: boolean;
  ending: boolean;
  feedbackError: TranslationKey | null;
  onCancel: () => void;
  onConfirm: () => void;
  onRetry: () => void;
  onCheck: () => void;
};

/** Xác nhận kết thúc và thẻ góp ý; tách khỏi panel chính để giữ hàm render dễ đọc. */
export function PracticeEndPanel({ conversation, confirmEnd, ending, feedbackError, onCancel, onConfirm, onRetry, onCheck }: PracticeEndPanelProps) {
  const { t } = useI18n();
  useEffect(() => {
    if (!confirmEnd) return;
    const close = (event: KeyboardEvent) => { if (event.key === 'Escape') onCancel(); };
    document.addEventListener('keydown', close);
    return () => document.removeEventListener('keydown', close);
  }, [confirmEnd, onCancel]);
  if (!conversation) return null;
  const ended = conversation.endedAt != null;
  return (
    <>
      {confirmEnd && !ended && (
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
      )}
      {(ending || conversation.feedback || feedbackError) && (
        <ConversationFeedbackCard feedback={conversation.feedback} ending={ending} errorKey={feedbackError} onRetry={onRetry} onCheck={onCheck} />
      )}
    </>
  );
}
