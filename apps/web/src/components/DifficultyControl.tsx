import { conversationDifficulties, type ConversationDifficulty } from '@companion/shared';
import type { TranslationKey } from '../i18n/dictionary';
import { useI18n } from '../i18n/useI18n';

const LABELS: Record<ConversationDifficulty, TranslationKey> = {
  easier: 'practice.difficultyEasier',
  standard: 'practice.difficultyStandard',
  harder: 'practice.difficultyHarder',
};

export type AutoDifficultyChange = { from: ConversationDifficulty; to: ConversationDifficulty };

type DifficultyControlProps = {
  value: ConversationDifficulty;
  /** Đang lưu mức mới hoặc buổi chưa sẵn sàng: khóa cả ba lựa chọn. */
  disabled: boolean;
  onChange: (value: ConversationDifficulty) => void;
  /** Tùy chọn cấp người dùng: tắt thì buổi không tự đổi mức. */
  autoAdjust: boolean;
  autoAdjustSaving: boolean;
  onAutoAdjustChange: (value: boolean) => void;
  /** Lần tự đổi vừa xảy ra cho câu trả lời gần nhất; null khi không có gì để hoàn tác. */
  autoAdjusted: AutoDifficultyChange | null;
  undoing: boolean;
  onUndo: () => void;
};

/**
 * Ba mức độ khó của buổi luyện (blueprint 3.3). Mức đang dùng có `aria-pressed`
 * và kiểu nổi bật; đổi mức chỉ ảnh hưởng lượt AI kế tiếp, không sửa lượt đã trả lời.
 * Công tắc tự điều chỉnh nằm cùng nhóm để người học luôn thấy và tắt được.
 */
export function DifficultyControl({
  value, disabled, onChange, autoAdjust, autoAdjustSaving, onAutoAdjustChange, autoAdjusted, undoing, onUndo,
}: DifficultyControlProps) {
  const { t } = useI18n();
  return (
    <div className="practice-difficulty">
      <div className="practice-difficulty-options" role="group" aria-label={t('practice.difficultyLabel')}>
        {conversationDifficulties.map((level) => (
          <button key={level} type="button" className="practice-difficulty-option"
            aria-pressed={value === level} disabled={disabled} onClick={() => onChange(level)}>
            {t(LABELS[level])}
          </button>
        ))}
      </div>
      <label className="practice-auto-difficulty">
        <input type="checkbox" checked={autoAdjust} disabled={autoAdjustSaving}
          onChange={(event) => onAutoAdjustChange(event.target.checked)} />
        <span>{t('practice.autoDifficulty')}</span>
      </label>
      <span className="practice-auto-difficulty-hint">{t('practice.autoDifficultyHint')}</span>
      <span className="practice-difficulty-note">{t('practice.difficultyNextTurn')}</span>
      {autoAdjusted && (
        <div className="practice-auto-difficulty-notice">
          <span role="status">{t('practice.autoDifficultyChanged', { level: t(LABELS[autoAdjusted.to]) })}</span>
          <button type="button" className="practice-auto-difficulty-undo" disabled={undoing} onClick={onUndo}>
            {t('practice.autoDifficultyUndo')}
          </button>
        </div>
      )}
    </div>
  );
}
