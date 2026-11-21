import { useEffect, useState } from 'react';
import { topics, type Conversation } from '@companion/shared';
import { useI18n } from '../i18n/useI18n';
import { trapDialogFocus } from './dialogFocus';

type TopicChangeControlProps = {
  /** Chủ đề đang dùng của buổi; null với buổi cũ trước CHAKRA-35. */
  currentTopic: Conversation['topic'];
  /** Một thao tác khác đang chạy: khóa nút để không ghi đè trạng thái vừa đọc. */
  disabled: boolean;
  saving: boolean;
  onChange: (topicId: string) => void;
};

/**
 * Nút **Đổi chủ đề** ngay trong buổi luyện (blueprint 3.3, CHAKRA-133).
 * Hộp xác nhận nói rõ lượt đã luyện, ghi chú và bản nháp vẫn giữ nguyên; chỉ gọi API
 * khi bấm xác nhận, và chỉ gửi chủ đề khác chủ đề đang dùng.
 */
export function TopicChangeControl({ currentTopic, disabled, saving, onChange }: TopicChangeControlProps) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const close = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpen(false); };
    document.addEventListener('keydown', close);
    return () => document.removeEventListener('keydown', close);
  }, [open]);

  function show() {
    setSelected(currentTopic);
    setOpen(true);
  }

  function confirm() {
    if (!selected || selected === currentTopic) return;
    setOpen(false);
    onChange(selected);
  }

  return (
    <div className="practice-topic">
      <button type="button" className="button button-secondary button-compact"
        disabled={disabled || saving} onClick={show}>
        {t('practice.topicChange')}
      </button>
      {open && (
        <div className="end-confirm-backdrop">
          <div className="end-confirm topic-change" role="dialog" aria-modal="true"
            aria-labelledby="topic-change-title" onKeyDown={trapDialogFocus}>
            <h2 id="topic-change-title">{t('practice.topicChangeTitle')}</h2>
            <p>{t('practice.topicChangeHint')}</p>
            <div className="topic-change-options" role="radiogroup" aria-label={t('practice.topicChangeLabel')}>
              {topics.map((topic) => (
                <label key={topic.id} className="topic-change-option">
                  <input type="radio" name="practice-topic" value={topic.id}
                    checked={selected === topic.id} onChange={() => setSelected(topic.id)} />
                  <span className="topic-change-name" lang="en">{topic.title}</span>
                  <span className="topic-change-level">{t('home.topicLevel', { level: topic.level })}</span>
                  {topic.id === currentTopic && (
                    <span className="topic-change-current">{t('practice.topicChangeCurrent')}</span>
                  )}
                </label>
              ))}
            </div>
            <div className="end-confirm-actions">
              <button type="button" className="button button-ghost button-compact" autoFocus onClick={() => setOpen(false)}>
                {t('practice.topicChangeCancel')}
              </button>
              <button type="button" className="button button-primary button-compact"
                disabled={!selected || selected === currentTopic} onClick={confirm}>
                {t('practice.topicChangeAction')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
