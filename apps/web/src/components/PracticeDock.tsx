import { useEffect, useRef, useState, type FormEvent } from 'react';
import { hintsByTopicId, type Conversation } from '@companion/shared';
import type { Recording, RecordingErrorCode } from '../lib/audio-recorder';
import { ConversationComposer } from './ConversationComposer';
import { ConversationHints } from './ConversationHints';
import { ChevronDownIcon } from './icons';
import { SessionNote } from './SessionNote';
import { VoiceRecorder } from './VoiceRecorder';
import { PracticeAlerts } from './PracticeStates';
import { useI18n } from '../i18n/useI18n';
import type { TranslationKey } from '../i18n/dictionary';

/** Ghi nhớ lựa chọn thu gọn trên thiết bị; trình duyệt chặn lưu trữ thì chỉ giữ trong phiên. */
const COLLAPSED_STORAGE_KEY = 'chakra.practice-dock-collapsed';

function readCollapsed() {
  try {
    return window.localStorage.getItem(COLLAPSED_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function saveCollapsed(collapsed: boolean) {
  try {
    window.localStorage.setItem(COLLAPSED_STORAGE_KEY, collapsed ? '1' : '0');
  } catch {
    // Không lưu được thì trạng thái vẫn đúng trong phiên hiện tại.
  }
}

type PracticeDockProps = {
  conversation: Conversation | null;
  /** Buổi đã khóa gửi (kết thúc/đang tạo nhận xét/lỗi kết thúc): không hiện bảng nhập. */
  locked: boolean;
  /** `desktop`: thẻ nhập trong cột giữa, không có chip gợi ý/ghi chú vì hai mục nằm bên phải. */
  variant?: 'mobile' | 'desktop';
  message: TranslationKey | null;
  input: string;
  pending: boolean;
  busy: boolean;
  textDisabled: boolean;
  submitDisabled: boolean;
  offline: boolean;
  recording: Recording | null;
  seconds: number;
  audioBusy: boolean;
  pendingAudio: { turnId: string; blob: Blob; seconds: number } | null;
  audioError: TranslationKey | null;
  micError: RecordingErrorCode | null;
  onChangeInput: (value: string) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  onNoteChange: (note: Conversation['note']) => void;
  onStart: () => void;
  onStop: () => void;
  onCancel: () => void;
  onResend: () => void;
  onDiscard: () => void;
  onCancelUpload: () => void;
};

/**
 * Bảng nhập dính đáy của mobile hoặc thẻ nhập trong cột giữa của desktop:
 * cảnh báo thao tác, cụm ghi âm, ô gõ và (chỉ mobile) hai chip gợi ý/ghi chú.
 * Mobile thu gọn được còn thanh mic; trạng thái nhớ trên thiết bị và tự mở khi đang bận hoặc có lỗi.
 * Tách khỏi panel để phần điều phối trạng thái dễ đọc.
 */
export function PracticeDock({
  conversation, locked, variant = 'mobile', message, input, pending, busy, textDisabled, submitDisabled, offline,
  recording, seconds, audioBusy, pendingAudio, audioError, micError, onChangeInput, onSubmit, onNoteChange,
  onStart, onStop, onCancel, onResend, onDiscard, onCancelUpload,
}: PracticeDockProps) {
  const { t } = useI18n();
  const [collapsed, setCollapsed] = useState(readCollapsed);
  const toggleRef = useRef<HTMLButtonElement>(null);
  const moveFocus = useRef(false);

  // Nút thu gọn/mở rộng bị thay thế khi đổi trạng thái; giữ focus trên nút mới thay vì rơi về body.
  useEffect(() => {
    if (!moveFocus.current) return;
    moveFocus.current = false;
    toggleRef.current?.focus();
  }, [collapsed]);

  if (!conversation || locked) return null;
  const desktop = variant === 'desktop';
  // Trạng thái đang bận hoặc lỗi phải mở rộng: thu gọn không được che nút dừng, tiến trình hay cảnh báo.
  const mustExpand = recording !== null || audioBusy || pendingAudio !== null || audioError !== null
    || micError !== null || message !== null;

  function changeCollapsed(next: boolean) {
    moveFocus.current = true;
    saveCollapsed(next);
    setCollapsed(next);
  }

  const recorder = (
    <VoiceRecorder recording={recording} seconds={seconds} audioBusy={audioBusy} pendingAudio={pendingAudio}
      audioError={audioError} micError={micError} busy={busy} offline={offline}
      onStart={onStart} onStop={onStop} onCancel={onCancel} onResend={onResend} onDiscard={onDiscard}
      onCancelUpload={onCancelUpload} />
  );

  if (!desktop && collapsed && !mustExpand) {
    return (
      <div className="practice-dock practice-dock-collapsed">
        <div className="dock-collapsed">
          {recorder}
          <button ref={toggleRef} type="button" className="dock-toggle dock-toggle-expand"
            aria-expanded="false" aria-label={t('practice.expandDock')} onClick={() => { changeCollapsed(false); }}>
            <ChevronDownIcon />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className={`practice-dock${desktop ? ' practice-dock-desktop' : ''}`}>
      <PracticeAlerts message={message} />

      {recorder}

      <ConversationComposer input={input} retry={pending} textDisabled={textDisabled} submitDisabled={submitDisabled}
        offline={offline} multiline={desktop} onChange={onChangeInput} onSubmit={onSubmit} />

      {!desktop && (
        <div className="dock-actions">
          <ConversationHints key={conversation.id} hints={hintsByTopicId(conversation.topic)} />
          <SessionNote key={conversation.id} conversationId={conversation.id} note={conversation.note} onChange={onNoteChange} />
          {!mustExpand && (
            <button ref={toggleRef} type="button" className="dock-toggle"
              aria-expanded="true" aria-label={t('practice.collapseDock')} onClick={() => { changeCollapsed(true); }}>
              <ChevronDownIcon />
            </button>
          )}
        </div>
      )}
    </div>
  );
}
