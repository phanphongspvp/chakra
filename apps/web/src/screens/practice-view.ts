import type { Conversation, SendTurn } from '@companion/shared';
import type { RecordingErrorCode } from '../lib/audio-recorder';
import type { TranslationKey } from '../i18n/dictionary';
import type { useI18n } from '../i18n/useI18n';

type Translate = ReturnType<typeof useI18n>['t'];

export const RECORDING_MESSAGES: Record<RecordingErrorCode, TranslationKey> = {
  denied: 'recordingError.denied',
  missing: 'recordingError.missing',
  unsupported: 'recordingError.unsupported',
  failed: 'recordingError.failed',
};

// Mã lỗi khi gửi âm thanh: thông điệp hiển thị và có giữ bản ghi để gửi lại hay không.
export const AUDIO_FAILURES: Record<number, { error: TranslationKey; retry: boolean }> = {
  400: { error: 'conversationError.audioInvalid', retry: false },
  409: { error: 'conversationError.audioDuplicate', retry: false },
  413: { error: 'conversationError.audioTooLarge', retry: false },
  415: { error: 'conversationError.audioInvalid', retry: false },
  422: { error: 'conversationError.audioNotRecognized', retry: false },
  429: { error: 'conversationError.audioQuota', retry: true },
  502: { error: 'conversationError.audioProviderUnknown', retry: false },
  // 503 xảy ra trước khi có bản chép lời (file tạm, cơ sở dữ liệu, hủy khi chờ); gửi lại cùng lượt không tính phí trùng.
  503: { error: 'conversationError.audioBusy', retry: true },
};

export const AUDIO_RESULTS: Record<string, TranslationKey | null> = {
  replied: null,
  unknown: 'conversationError.audioUnknown',
  transcribed: 'conversationError.transcribed',
};

/**
 * Lượt `failed` đã lưu thì gửi lại đúng `turnId` cũ: API trả kết quả đã lưu hoặc gọi lại LLM
 * một lần, không tạo lượt mới và không tính phí hai lần.
 */
export function retryTurnOf(value: Conversation | null): SendTurn | null {
  const failed = value?.turns.find((turn) => turn.status === 'failed');
  return failed ? { turnId: failed.turnId, input: failed.input } : null;
}

export function textInputDisabled(locked: boolean, busy: boolean, pending: boolean, failed: boolean, recording: boolean, audioBusy: boolean, pendingAudio: boolean, online: boolean) {
  return locked || busy || pending || failed || recording || audioBusy || pendingAudio || !online;
}

export function submitButtonDisabled(locked: boolean, busy: boolean, audioBusy: boolean, recording: boolean, pendingAudio: boolean, online: boolean) {
  return locked || busy || audioBusy || recording || pendingAudio || !online;
}

/** Khoảng chống bấm lặp sau khi tạo buổi xong, tính bằng mili giây (CHAKRA-144). */
export const NEW_SESSION_COOLDOWN_MS = 1000;

/** Tạo buổi mới cần xác nhận khi buổi đang mở đã có lượt hoặc ô nhập có bản nháp (CHAKRA-144). */
export function needsNewSessionConfirm(conversation: Conversation | null, draft: string) {
  return conversation !== null && conversation.endedAt === null
    && (conversation.turns.length > 0 || draft.trim() !== '');
}

/** Chỉ buổi đã có lượt trả lời mới kết thúc được (CHAKRA-144). */
export function canEndSession(conversation: Conversation | null) {
  return conversation !== null && conversation.turns.length > 0;
}

/**
 * Buổi đang mở mà chưa có lượt trả lời thì không kết thúc được (CHAKRA-144).
 * Buổi đã kết thúc vẫn dùng lại `end` để kiểm tra nhận xét `unknown` hoặc thử lại.
 */
export function blocksEmptyEnd(action: 'end' | 'retry', conversation: Conversation | null) {
  return action === 'end' && conversation !== null && conversation.endedAt === null
    && !canEndSession(conversation);
}

/** Ba quyết định giao diện khi buổi đã kết thúc hoặc lần kết thúc trước bị lỗi. */
export function viewState(conversation: Conversation | null, ending: boolean, feedbackError: TranslationKey | null, showTranscript: boolean) {
  const ended = conversation?.endedAt != null;
  const locked = ended || ending || feedbackError !== null;
  return { locked, feedbackView: locked && !showTranscript, backToFeedback: showTranscript && locked };
}

export function pendingTurnOf(pending: SendTurn | null, conversation: Conversation | null) {
  if (!pending || !conversation) return null;
  return conversation.turns.some((turn) => turn.turnId === pending.turnId) ? null : pending;
}

/** Khóa chọn buổi khi một thao tác khác đang chạy, giống các nút trên đầu màn. */
export function sessionsLocked(busy: boolean, pending: boolean, recording: boolean, audioBusy: boolean, ending: boolean) {
  return busy || pending || recording || audioBusy || ending;
}

export type VoicePhase = 'offline' | 'error' | 'listening' | 'thinking' | 'speaking' | 'ready';

export const VOICE_PHASE_KEYS: Record<VoicePhase, TranslationKey> = {
  offline: 'practice.phaseOffline',
  error: 'practice.phaseError',
  listening: 'practice.phaseListening',
  thinking: 'practice.phaseThinking',
  speaking: 'practice.phaseSpeaking',
  ready: 'practice.phaseReady',
};

/** Xác định một trạng thái giọng nói duy nhất cho thanh chỉ báo trong phòng luyện nói (CHAKRA-153). */
export function voicePhaseOf(state: {
  online: boolean;
  recording: boolean;
  audioBusy: boolean;
  busy: boolean;
  pending: boolean;
  speech: { state: 'loading' | 'playing' } | null;
  errors: ReadonlyArray<unknown>;
}): VoicePhase {
  if (!state.online) return 'offline';
  if (state.recording) return 'listening';
  if (state.audioBusy || (state.busy && state.pending)) return 'thinking';
  if (state.speech?.state === 'playing' || state.speech?.state === 'loading') return 'speaking';
  if (state.errors.some((item) => item !== null && item !== undefined)) return 'error';
  return 'ready';
}

export function practiceStatus(locked: boolean, online: boolean, busy: boolean, audioBusy: boolean, hasConversation: boolean,
  topicReady: boolean, sendFailed: boolean, t: Translate) {
  if (locked) return t('practice.statusEnded');
  if (!online) return t('practice.offlineStatus');
  if (busy) return t('practice.statusBusy');
  if (sendFailed) return t('practice.statusSendFailed');
  if (audioBusy) return t('practice.statusAudioBusy');
  if (hasConversation) return t('practice.statusReady');
  return topicReady ? t('practice.statusNoSession') : t('practice.topicUnavailable');
}
