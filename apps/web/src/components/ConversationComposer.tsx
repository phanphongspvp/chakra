import type { FormEvent } from 'react';
import { useI18n } from '../i18n/useI18n';

/** Giới hạn hiển thị của ô nhập; nhỏ hơn giới hạn 2000 ký tự của API nên không đổi hợp đồng. */
export const MAX_MESSAGE_LENGTH = 1000;

type ConversationComposerProps = {
  input: string;
  pending: boolean;
  textDisabled: boolean;
  submitDisabled: boolean;
  onChange: (value: string) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
};

/** Ô nhập câu trả lời bằng văn bản, bộ đếm ký tự và nút gửi hoặc thử lại cùng lượt. */
export function ConversationComposer({ input, pending, textDisabled, submitDisabled, onChange, onSubmit }: ConversationComposerProps) {
  const { t } = useI18n();
  return (
    <form className="composer" onSubmit={onSubmit}>
      <p className="composer-hint">{t('practice.orType')}</p>
      <label className="sr-only" htmlFor="conversation-input">{t('practice.messageLabel')}</label>
      <div className="composer-row">
        <input id="conversation-input" type="text" required maxLength={MAX_MESSAGE_LENGTH} value={input} lang="en"
          autoComplete="off" enterKeyHint="send" placeholder={t('practice.messagePlaceholder')}
          disabled={textDisabled} onChange={(event) => onChange(event.target.value)} />
        <button className="button button-primary button-compact composer-send" type="submit"
          aria-label={pending ? t('practice.retryTurn') : t('practice.send')}
          disabled={submitDisabled || !input.trim()}>
          {pending ? t('practice.retryShort') : t('practice.sendShort')}
        </button>
      </div>
      <p className="composer-count">{t('practice.charCount', { count: input.length, max: MAX_MESSAGE_LENGTH })}</p>
    </form>
  );
}
