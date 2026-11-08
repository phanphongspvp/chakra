import { useEffect, useState } from 'react';
import { hintLevels, type HintLevel, type TopicHints } from '@companion/shared';
import { LightbulbIcon } from './icons';
import { useI18n } from '../i18n/useI18n';
import type { TranslationKey } from '../i18n/dictionary';

const HINT_LABELS: Record<HintLevel, TranslationKey> = {
  vocabulary: 'practice.hintVocabulary',
  sentenceStructure: 'practice.hintStructure',
  sampleAnswer: 'practice.hintSample',
};

type ConversationHintsProps = {
  /** Gợi ý của chủ đề đang mở; `undefined` khi chủ đề cũ hoặc mã lạ. */
  hints: TopicHints | undefined;
};

/**
 * Gợi ý tĩnh của chủ đề, hiện từng mức khi người dùng bấm.
 * Không gửi lượt mới, không gọi AI/TTS và không đổi dữ liệu buổi học.
 * Nội dung nằm trong bảng nổi để cụm nhập liệu dính đáy không cao thêm khi mở đủ gợi ý.
 */
export function ConversationHints({ hints }: ConversationHintsProps) {
  const { t } = useI18n();
  const [shown, setShown] = useState(0);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const close = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpen(false); };
    document.addEventListener('keydown', close);
    return () => document.removeEventListener('keydown', close);
  }, [open]);
  if (!hints) return null;
  const next = hintLevels[shown];

  function toggle() {
    setOpen((value) => {
      if (!value) setShown((current) => current === 0 ? 1 : current);
      return !value;
    });
  }

  return (
    <section className="conversation-hints" aria-label={t('practice.hintsLabel')}>
      {open && (
        <div className="hint-popover">
          <ul className="hint-list">
            {hintLevels.slice(0, shown).map((level) => (
              <li key={level} className="hint-item">
                <span className="hint-label">{t(HINT_LABELS[level])}</span>
                <span className="hint-text" lang="en">{hints[level]}</span>
              </li>
            ))}
          </ul>
          {next ? (
            <button type="button" className="button button-ghost button-compact" onClick={() => setShown((value) => value + 1)}>
              {t('practice.hintsMore')}
            </button>
          ) : (
            <p className="hint-done">{t('practice.hintsDone')}</p>
          )}
        </div>
      )}
      <button type="button" className="button button-ghost button-compact" aria-expanded={open} onClick={toggle}>
        <LightbulbIcon />
        {open ? t('practice.hintsHide') : t('practice.hintsShow')}
      </button>
    </section>
  );
}
