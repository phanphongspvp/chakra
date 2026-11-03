import type { FormEvent } from 'react';
import { useI18n } from '../i18n/useI18n';

type ConversationComposerProps = {
  input: string;
  pending: boolean;
  textDisabled: boolean;
  submitDisabled: boolean;
  onChange: (value: string) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
};

/** Ô nhập câu trả lời bằng văn bản và nút gửi hoặc thử lại cùng lượt. */
export function ConversationComposer({ input, pending, textDisabled, submitDisabled, onChange, onSubmit }: ConversationComposerProps) {
  const { t } = useI18n();
  return (
    <form className="composer" onSubmit={onSubmit}>
      <label htmlFor="conversation-input">{t('practice.messageLabel')}</label>
      <textarea id="conversation-input" required maxLength={2000} rows={2} value={input} lang="en"
        placeholder={t('practice.messagePlaceholder')}
        disabled={textDisabled} onChange={(event) => onChange(event.target.value)} />
      <button className="button button-primary button-wide" type="submit" disabled={submitDisabled || !input.trim()}>
        {pending ? t('practice.retryTurn') : t('practice.send')}
      </button>
    </form>
  );
}
