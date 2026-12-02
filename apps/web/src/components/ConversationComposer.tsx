import type { FormEvent } from 'react';
import { useI18n } from '../i18n/useI18n';

/** Giới hạn hiển thị của ô nhập; nhỏ hơn giới hạn 2000 ký tự của API nên không đổi hợp đồng. */
export const MAX_MESSAGE_LENGTH = 1000;

type ConversationComposerProps = {
  input: string;
  /** Lượt trước đã thất bại: gửi lại đúng `turnId` cũ thay vì tạo lượt mới. */
  retry: boolean;
  textDisabled: boolean;
  submitDisabled: boolean;
  offline: boolean;
  /** Bố cục desktop dùng vùng nhập nhiều dòng trong thẻ trắng thay cho ô một dòng. */
  multiline?: boolean;
  onChange: (value: string) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
};

/** Ô nhập câu trả lời bằng văn bản, bộ đếm ký tự và nút gửi hoặc gửi lại cùng lượt. */
export function ConversationComposer({
  input, retry, textDisabled, submitDisabled, offline, multiline = false, onChange, onSubmit,
}: ConversationComposerProps) {
  const { t } = useI18n();
  const placeholder = offline && !input ? t('practice.messagePlaceholderOffline') : t('practice.messagePlaceholder');
  return (
    <form className={`composer${multiline ? ' composer-multiline' : ''}`} onSubmit={onSubmit}>
      <label className={multiline ? 'composer-label' : 'sr-only'} htmlFor="conversation-input">
        {multiline ? t('practice.answerLabel') : t('practice.messageLabel')}
      </label>
      {!retry && <p className="composer-hint">{t('practice.orType')}</p>}
      <div className={`composer-row${retry ? ' composer-row-retry' : ''}`}>
        {multiline ? (
          <textarea id="conversation-input" required maxLength={MAX_MESSAGE_LENGTH} value={input} lang="en" rows={3}
            autoComplete="off" placeholder={placeholder} disabled={textDisabled}
            onChange={(event) => onChange(event.target.value)} />
        ) : (
          <input id="conversation-input" type="text" required maxLength={MAX_MESSAGE_LENGTH} value={input} lang="en"
            autoComplete="off" enterKeyHint="send" placeholder={placeholder}
            disabled={textDisabled} onChange={(event) => onChange(event.target.value)} />
        )}
        <button className={`button ${retry ? 'button-primary' : 'button-secondary'} button-compact composer-send`} type="submit"
          aria-label={retry ? t('practice.retryTurnAction') : t('practice.send')}
          disabled={submitDisabled || !input.trim()}>
          {retry ? t('practice.retryTurnAction') : t('practice.sendShort')}
        </button>
      </div>
      {retry && <p className="composer-hint">{t('practice.retryOrRecord')}</p>}
      <p className="composer-count">{t('practice.charCount', { count: input.length, max: MAX_MESSAGE_LENGTH })}</p>
    </form>
  );
}
