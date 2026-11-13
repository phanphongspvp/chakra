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

/** Nút mở mức kế tiếp: desktop gọi đúng tên mức, mobile giữ nhãn ngắn "Gợi ý thêm". */
const PANEL_NEXT_LABELS: Partial<Record<HintLevel, TranslationKey>> = {
  sentenceStructure: 'practice.hintsNextStructure',
  sampleAnswer: 'practice.hintsNextSample',
};

type ConversationHintsProps = {
  /** Gợi ý của chủ đề đang mở; `undefined` khi chủ đề cũ hoặc mã lạ. */
  hints: TopicHints | undefined;
  /** `popover`: chip nổi trên bảng nhập của mobile; `panel`: thẻ trong cột phải desktop. */
  variant?: 'popover' | 'panel';
};

/**
 * Gợi ý tĩnh của chủ đề, hiện từng mức khi người dùng bấm.
 * Không gửi lượt mới, không gọi AI/TTS và không đổi dữ liệu buổi học.
 * Mobile giữ bảng nổi để cụm nhập liệu dính đáy không cao thêm; desktop đặt thẻ trong cột phải.
 */
export function ConversationHints({ hints, variant = 'popover' }: ConversationHintsProps) {
  const { t } = useI18n();
  const panel = variant === 'panel';
  const [shown, setShown] = useState(0);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const close = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpen(false); };
    document.addEventListener('keydown', close);
    return () => document.removeEventListener('keydown', close);
  }, [open]);
  if (!hints) return null;
  // Cột desktop luôn mở mức đầu tiên; mobile giữ nguyên số mức đã bấm khi đổi bố cục.
  const visible = panel ? Math.max(shown, 1) : shown;
  const next = hintLevels[visible];

  function toggle() {
    setOpen((value) => {
      if (!value) setShown((current) => current === 0 ? 1 : current);
      return !value;
    });
  }

  if (panel) {
    return (
      <section className="side-block hints-panel" aria-label={t('practice.hintsLabel')}>
        <h2 className="side-block-title">{t('practice.hintsShow')}</h2>
        <div className="side-card">
          <ul className="hint-list">
            {hintLevels.slice(0, visible).map((level) => (
              <li key={level} className="hint-item">
                <span className="hint-label">{t(HINT_LABELS[level])}</span>
                <span className="hint-text" lang="en">{hints[level]}</span>
              </li>
            ))}
          </ul>
          {next ? (
            <button type="button" className="button button-secondary button-compact hints-next" onClick={() => setShown(visible + 1)}>
              {t(PANEL_NEXT_LABELS[next] ?? 'practice.hintsMore')}
            </button>
          ) : (
            <p className="hint-done">{t('practice.hintsDone')}</p>
          )}
        </div>
      </section>
    );
  }

  return (
    <section className="conversation-hints" aria-label={t('practice.hintsLabel')}>
      {open && (
        <div className="dock-popover hint-popover">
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
      <button type="button" className="dock-chip" aria-expanded={open} onClick={toggle}>
        <LightbulbIcon />
        {open ? t('practice.hintsHide') : t('practice.hintsShow')}
      </button>
    </section>
  );
}
