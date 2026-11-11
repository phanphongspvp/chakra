import type { FormEvent } from 'react';
import { hintsByTopicId, type Conversation } from '@companion/shared';
import type { Recording, RecordingErrorCode } from '../lib/audio-recorder';
import { ConversationComposer } from './ConversationComposer';
import { ConversationHints } from './ConversationHints';
import { SessionNote } from './SessionNote';
import { VoiceRecorder } from './VoiceRecorder';
import { PracticeAlerts } from './PracticeStates';
import type { TranslationKey } from '../i18n/dictionary';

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
 * Tách khỏi panel để phần điều phối trạng thái dễ đọc.
 */
export function PracticeDock({
  conversation, locked, variant = 'mobile', message, input, pending, busy, textDisabled, submitDisabled, offline,
  recording, seconds, audioBusy, pendingAudio, audioError, micError, onChangeInput, onSubmit, onNoteChange,
  onStart, onStop, onCancel, onResend, onDiscard, onCancelUpload,
}: PracticeDockProps) {
  if (!conversation || locked) return null;
  const desktop = variant === 'desktop';
  return (
    <div className={`practice-dock${desktop ? ' practice-dock-desktop' : ''}`}>
      <PracticeAlerts message={message} />

      <VoiceRecorder recording={recording} seconds={seconds} audioBusy={audioBusy} pendingAudio={pendingAudio}
        audioError={audioError} micError={micError} busy={busy} offline={offline}
        onStart={onStart} onStop={onStop} onCancel={onCancel} onResend={onResend} onDiscard={onDiscard}
        onCancelUpload={onCancelUpload} />

      <ConversationComposer input={input} retry={pending} textDisabled={textDisabled} submitDisabled={submitDisabled}
        offline={offline} multiline={desktop} onChange={onChangeInput} onSubmit={onSubmit} />

      {!desktop && (
        <div className="dock-actions">
          <ConversationHints key={conversation.id} hints={hintsByTopicId(conversation.topic)} />
          <SessionNote key={conversation.id} conversationId={conversation.id} note={conversation.note} onChange={onNoteChange} />
        </div>
      )}
    </div>
  );
}
