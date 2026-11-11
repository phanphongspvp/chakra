import { useEffect, useRef, useState } from 'react';
import { ChevronDownIcon } from './icons';
import { SessionTopic } from './SessionTopic';
import { useI18n } from '../i18n/useI18n';

export type SessionOption = {
  id: string;
  createdAt: string;
  topic: string | null;
  topicTitle: string | null;
  number: number;
};

type SessionPickerProps = {
  sessions: SessionOption[];
  currentId: string | null;
  /** Số thứ tự của buổi đang mở khi buổi đó chưa có trong danh sách đã tải. */
  currentNumber: number | null;
  disabled: boolean;
  onOpenSession: (id: string) => void;
};

/**
 * Chip chọn buổi và danh sách buổi đã tải. Chỉ chuyển buổi khi danh sách đóng;
 * Escape trả focus về chip để dùng được hoàn toàn bằng bàn phím.
 */
export function SessionPicker({ sessions, currentId, currentNumber, disabled, onOpenSession }: SessionPickerProps) {
  const { t, formatDay } = useI18n();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const chip = useRef<HTMLButtonElement>(null);
  const options = useRef(new Map<string, HTMLButtonElement>());

  useEffect(() => {
    if (!open) return;
    const target = options.current.get(currentId ?? sessions[0]?.id ?? '');
    target?.focus();
  }, [open, currentId, sessions]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      chip.current?.focus();
    };
    const onPointer = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointer);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointer);
    };
  }, [open]);

  if (sessions.length === 0) return null;
  const current = sessions.find((session) => session.id === currentId);
  const number = current?.number ?? currentNumber ?? sessions[0]?.number ?? 1;

  return (
    <div className="session-picker" ref={root}>
      <button ref={chip} type="button" className="practice-chip" disabled={disabled}
        aria-expanded={open} onClick={() => setOpen((value) => !value)}>
        {t('practice.chip', { number })}
        <ChevronDownIcon />
      </button>

      {open && (
        <div className="session-menu" role="group" aria-label={t('practice.sessionLabel')}>
          <ul className="session-menu-list">
            {sessions.map((session) => (
              <li key={session.id}>
                <button type="button" className="session-option"
                  ref={(node) => { if (node) options.current.set(session.id, node); else options.current.delete(session.id); }}
                  aria-current={session.id === currentId ? 'true' : undefined}
                  onClick={() => { setOpen(false); onOpenSession(session.id); }}>
                  <span className="session-option-meta">
                    {t('practice.sessionOption', { number: session.number, date: formatDay(session.createdAt) })}
                  </span>
                  <SessionTopic className="session-option-title" topicId={session.topic} topicTitle={session.topicTitle} />
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
