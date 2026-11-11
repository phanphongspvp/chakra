import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { ConversationNote } from '@companion/shared';
import { deleteConversationNote, saveConversationNote } from '../lib/conversations';
import { NoteIcon } from './icons';
import { useI18n } from '../i18n/useI18n';
import type { TranslationKey } from '../i18n/dictionary';

type SessionNoteProps = {
  conversationId: string;
  note: ConversationNote | null;
  onChange: (note: ConversationNote | null) => void;
  /** `page`: nút pill và bảng ghi chú trong luồng màn nhận xét; `dock`: chip neo vào bảng nhập. */
  variant?: 'dock' | 'page';
};

const MAX_LENGTH = 2000;

/** Nút mở ghi chú: chip ở bảng nhập hoặc pill trong màn nhận xét. */
function NoteTrigger({ page, open, hasNote, onToggle }: { page: boolean; open: boolean; hasNote: boolean; onToggle: () => void }) {
  const { t } = useI18n();
  return (
    <button type="button" className={page ? 'button button-secondary button-compact' : 'dock-chip'}
      aria-expanded={open} onClick={onToggle}>
      <NoteIcon />
      {page ? t('feedback.openNote') : t('note.chip')}
      {hasNote && <span className="dock-chip-dot" aria-hidden="true" />}
    </button>
  );
}

function popoverClass(page: boolean) {
  return `dock-popover note-popover${page ? ' note-popover-page' : ''}`;
}

/** Ghi chú học tập của một buổi: tạo, sửa và xóa; nội dung chỉ gửi qua API của dự án. */
export function SessionNote({ conversationId, note, onChange, variant = 'dock' }: SessionNoteProps) {
  const { t, formatDate } = useI18n();
  const page = variant === 'page';
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(note?.content ?? '');
  const [busy, setBusy] = useState<'save' | 'delete' | null>(null);
  const [error, setError] = useState<TranslationKey | null>(null);
  const [status, setStatus] = useState<TranslationKey | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const controller = useRef<AbortController | null>(null);

  useEffect(() => () => controller.current?.abort(), []);
  useEffect(() => {
    if (!open) return;
    const close = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpen(false); };
    document.addEventListener('keydown', close);
    return () => document.removeEventListener('keydown', close);
  }, [open]);

  function startEdit() {
    setDraft(note?.content ?? '');
    setEditing(true);
    setError(null);
    setStatus(null);
    setConfirmDelete(false);
  }

  function cancelEdit() {
    setDraft(note?.content ?? '');
    setEditing(false);
    setError(null);
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const content = draft.trim();
    if (!content || busy) return;
    controller.current?.abort();
    const active = new AbortController();
    controller.current = active;
    setBusy('save');
    setError(null);
    setStatus(null);
    try {
      const saved = await saveConversationNote(conversationId, content, active.signal);
      if (active.signal.aborted) return;
      onChange(saved);
      setDraft(saved.content);
      setEditing(false);
      setStatus('note.saved');
    } catch {
      if (!active.signal.aborted) setError('note.saveError');
    } finally {
      if (!active.signal.aborted) setBusy(null);
    }
  }

  async function remove() {
    if (busy) return;
    controller.current?.abort();
    const active = new AbortController();
    controller.current = active;
    setBusy('delete');
    setError(null);
    setStatus(null);
    try {
      await deleteConversationNote(conversationId, active.signal);
      if (active.signal.aborted) return;
      onChange(null);
      setDraft('');
      setEditing(false);
      setConfirmDelete(false);
      setStatus('note.deleted');
    } catch {
      if (!active.signal.aborted) setError('note.deleteError');
    } finally {
      if (!active.signal.aborted) setBusy(null);
    }
  }

  return (
    <section className={`session-note${page ? ' session-note-page' : ''}`}>
      <NoteTrigger page={page} open={open} hasNote={note !== null} onToggle={() => setOpen((value) => !value)} />

      {open && (
        <div className={popoverClass(page)} role="group" aria-labelledby="session-note-title">
          <div className="note-head">
            <p className="eyebrow">{t('note.eyebrow')}</p>
            <h2 id="session-note-title">{t('note.title')}</h2>
          </div>

          {error && <p className="form-alert" role="alert">{t(error)}</p>}
          {status && <p className="meta" role="status">{t(status)}</p>}

          {editing ? (
            <form className="session-note-form" onSubmit={(event) => { void save(event); }}>
              <label htmlFor="session-note-input">{t('note.label')}</label>
              <textarea id="session-note-input" rows={4} maxLength={MAX_LENGTH} value={draft}
                placeholder={t('note.placeholder')} disabled={busy !== null}
                onChange={(event) => setDraft(event.target.value)} />
              <p className="meta">{t('note.limit', { count: draft.length, max: MAX_LENGTH })}</p>
              <div className="session-note-actions">
                <button type="submit" className="button button-primary button-compact" disabled={busy !== null || !draft.trim()}>
                  {busy === 'save' ? t('note.saving') : t('note.save')}
                </button>
                {note && (
                  <button type="button" className="button button-ghost button-compact" disabled={busy !== null} onClick={cancelEdit}>
                    {t('note.cancel')}
                  </button>
                )}
              </div>
            </form>
          ) : note ? (
            <>
              <p className="note-content">{note.content}</p>
              <p className="meta">{t('note.updatedAt', { date: formatDate(note.updatedAt) })}</p>
              <div className="session-note-actions">
                <button type="button" className="button button-secondary button-compact" disabled={busy !== null} onClick={startEdit}>
                  {t('note.edit')}
                </button>
                <button type="button" className="button button-ghost button-compact" disabled={busy !== null} onClick={() => setConfirmDelete(true)}>
                  {t('note.delete')}
                </button>
              </div>
              {confirmDelete && (
                <div className="session-note-confirm" role="group" aria-label={t('note.deleteConfirm')}>
                  <p>{t('note.deleteConfirm')}</p>
                  <div className="session-note-actions">
                    <button type="button" className="button button-secondary button-compact" disabled={busy !== null} onClick={() => { void remove(); }}>
                      {busy === 'delete' ? t('note.deleting') : t('note.deleteConfirmAction')}
                    </button>
                    <button type="button" className="button button-ghost button-compact" disabled={busy !== null} onClick={() => setConfirmDelete(false)}>
                      {t('note.cancel')}
                    </button>
                  </div>
                </div>
              )}
            </>
          ) : (
            <>
              <p className="meta">{t('note.empty')}</p>
              <button type="button" className="button button-secondary button-compact" onClick={startEdit}>
                {t('note.add')}
              </button>
            </>
          )}
        </div>
      )}
    </section>
  );
}
