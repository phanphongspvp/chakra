import { conversationLevels, type ConversationLevel } from '@companion/shared';
import { useI18n } from '../i18n/useI18n';

type LevelControlProps = {
  value: ConversationLevel;
  /** Đang lưu mức mới hoặc buổi chưa sẵn sàng: khóa cả ba lựa chọn. */
  disabled: boolean;
  onChange: (value: ConversationLevel) => void;
};

/**
 * Bộ chọn mức CEFR A1/A2/B1 của buổi luyện (blueprint 3.3, CHAKRA-149).
 * Mức đang dùng có `aria-pressed` và kiểu nổi bật; đổi mức chỉ ảnh hưởng
 * lượt AI kế tiếp, không sửa lượt đã trả lời và không thuộc tài khoản.
 */
export function LevelControl({ value, disabled, onChange }: LevelControlProps) {
  const { t } = useI18n();
  return (
    <div className="practice-level">
      <div className="practice-level-options" role="group" aria-label={t('practice.levelLabel')}>
        {conversationLevels.map((level) => (
          <button key={level} type="button" className="practice-level-option"
            aria-pressed={value === level} disabled={disabled} onClick={() => onChange(level)}>
            {level}
          </button>
        ))}
      </div>
      <span className="practice-level-note">{t('practice.levelNextTurn')}</span>
      <span className="practice-level-hint">{t('practice.levelHint')}</span>
    </div>
  );
}
