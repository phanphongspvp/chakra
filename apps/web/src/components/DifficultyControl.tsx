import { conversationDifficulties, type ConversationDifficulty } from '@companion/shared';
import type { TranslationKey } from '../i18n/dictionary';
import { useI18n } from '../i18n/useI18n';

const LABELS: Record<ConversationDifficulty, TranslationKey> = {
  easier: 'practice.difficultyEasier',
  standard: 'practice.difficultyStandard',
  harder: 'practice.difficultyHarder',
};

type DifficultyControlProps = {
  value: ConversationDifficulty;
  /** Đang lưu mức mới hoặc buổi chưa sẵn sàng: khóa cả ba lựa chọn. */
  disabled: boolean;
  onChange: (value: ConversationDifficulty) => void;
};

/**
 * Ba mức độ khó của buổi luyện (blueprint 3.3). Mức đang dùng có `aria-pressed`
 * và kiểu nổi bật; đổi mức chỉ ảnh hưởng lượt AI kế tiếp, không sửa lượt đã trả lời.
 */
export function DifficultyControl({ value, disabled, onChange }: DifficultyControlProps) {
  const { t } = useI18n();
  return (
    <div className="practice-difficulty" role="group" aria-label={t('practice.difficultyLabel')}>
      <div className="practice-difficulty-options">
        {conversationDifficulties.map((level) => (
          <button key={level} type="button" className="practice-difficulty-option"
            aria-pressed={value === level} disabled={disabled} onClick={() => onChange(level)}>
            {t(LABELS[level])}
          </button>
        ))}
      </div>
      <span className="practice-difficulty-note">{t('practice.difficultyNextTurn')}</span>
    </div>
  );
}
