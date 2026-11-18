import { useEffect, useRef, useState, type FormEvent } from 'react';
import { type Conversation, type ConversationDurationMinutes, type ConversationListItem, type SendTurn, type Turn, defaultConversationDurationMinutes } from '@companion/shared';
import {
  ConversationRequestError, createConversation, endConversation, listConversations, readConversation, retryConversationFeedback,
  sendConversationAudio, sendConversationTurn,
} from '../lib/conversations';
import { RecordingError, startAudioRecording, type Recording, type RecordingErrorCode } from '../lib/audio-recorder';
import { PracticeBody } from '../components/PracticeBody';
import { PracticeDock } from '../components/PracticeDock';
import { PracticeHeader } from '../components/PracticeHeader';
import { PracticeSessions } from '../components/PracticeSessions';
import { PracticeSide } from '../components/PracticeSide';
import { PracticeOfflineBanner } from '../components/PracticeStates';
import { PracticeTimerArea } from '../components/PracticeTimer';
import { useIsDesktopLayout } from '../hooks/useIsDesktopLayout';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { useConversationSettings } from '../hooks/useConversationSettings';
import { useAutoDifficultyPreference } from '../hooks/useAutoDifficultyPreference';
import { useAutoDifficultyNotice } from '../hooks/useAutoDifficultyNotice';
import { practiceTimerState, usePracticeTimer } from '../hooks/usePracticeTimer';
import { useSpeechPlayback } from '../hooks/useSpeechPlayback';
import { useTurnTranslations } from '../hooks/useTurnTranslations';
import { isOnline } from '../lib/network';
import { useI18n } from '../i18n/useI18n';
import type { TranslationKey } from '../i18n/dictionary';

const RECORDING_MESSAGES: Record<RecordingErrorCode, TranslationKey> = {
  denied: 'recordingError.denied',
  missing: 'recordingError.missing',
  unsupported: 'recordingError.unsupported',
  failed: 'recordingError.failed',
};

// Mã lỗi khi gửi âm thanh: thông điệp hiển thị và có giữ bản ghi để gửi lại hay không.
const AUDIO_FAILURES: Record<number, { error: TranslationKey; retry: boolean }> = {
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

const AUDIO_RESULTS: Record<string, TranslationKey | null> = {
  replied: null,
  unknown: 'conversationError.audioUnknown',
  transcribed: 'conversationError.transcribed',
};

/**
 * Lượt `failed` đã lưu thì gửi lại đúng `turnId` cũ: API trả kết quả đã lưu hoặc gọi lại LLM
 * một lần, không tạo lượt mới và không tính phí hai lần.
 */
function retryTurnOf(value: Conversation | null): SendTurn | null {
  const failed = value?.turns.find((turn) => turn.status === 'failed');
  return failed ? { turnId: failed.turnId, input: failed.input } : null;
}

function textInputDisabled(locked: boolean, busy: boolean, pending: boolean, failed: boolean, recording: boolean, audioBusy: boolean, pendingAudio: boolean, online: boolean) {
  return locked || busy || pending || failed || recording || audioBusy || pendingAudio || !online;
}

function submitButtonDisabled(locked: boolean, busy: boolean, audioBusy: boolean, recording: boolean, pendingAudio: boolean, online: boolean) {
  return locked || busy || audioBusy || recording || pendingAudio || !online;
}

/** Ba quyết định giao diện khi buổi đã kết thúc hoặc lần kết thúc trước bị lỗi. */
function viewState(conversation: Conversation | null, ending: boolean, feedbackError: TranslationKey | null, showTranscript: boolean) {
  const ended = conversation?.endedAt != null;
  const locked = ended || ending || feedbackError !== null;
  return { locked, feedbackView: locked && !showTranscript, backToFeedback: showTranscript && locked };
}

function pendingTurnOf(pending: SendTurn | null, conversation: Conversation | null) {
  if (!pending || !conversation) return null;
  return conversation.turns.some((turn) => turn.turnId === pending.turnId) ? null : pending;
}

/** Khóa chọn buổi khi một thao tác khác đang chạy, giống các nút trên đầu màn. */
function sessionsLocked(busy: boolean, pending: boolean, recording: boolean, audioBusy: boolean, ending: boolean) {
  return busy || pending || recording || audioBusy || ending;
}

function practiceStatus(locked: boolean, online: boolean, busy: boolean, audioBusy: boolean, hasConversation: boolean,
  topicReady: boolean, sendFailed: boolean, t: ReturnType<typeof useI18n>['t']) {
  if (locked) return t('practice.statusEnded');
  if (!online) return t('practice.offlineStatus');
  if (busy) return t('practice.statusBusy');
  if (sendFailed) return t('practice.statusSendFailed');
  if (audioBusy) return t('practice.statusAudioBusy');
  if (hasConversation) return t('practice.statusReady');
  return topicReady ? t('practice.statusNoSession') : t('practice.topicUnavailable');
}

type ConversationPanelProps = {
  /** Mở đúng buổi được chọn từ Lịch sử; để trống thì mở buổi gần nhất. */
  initialConversationId?: string | null;
  /** Số thứ tự của buổi được chọn, dùng khi buổi đó nằm ngoài trang đầu. */
  initialSessionNumber?: number | null;
  /** Chủ đề cho buổi tạo mới tại đây; `null` khi chưa có gợi ý hôm nay. */
  newSessionTopicId: string | null;
  /** Thời lượng đã chọn ở Trang chủ, lưu vào buổi tạo mới tại đây. */
  newSessionDurationMinutes?: ConversationDurationMinutes;
  /** Người đang đăng nhập, dùng để lưu mốc đã chúc trên trình duyệt; bỏ trống thì không chúc. */
  userId?: string | undefined;
  /** Tùy chọn tự điều chỉnh độ khó đã lưu; bỏ trống thì bật như mặc định của backend. */
  autoDifficulty?: boolean;
  onAutoDifficultyChange?: (value: boolean) => void;
};

type SessionOption = ConversationListItem & { number: number };

export function ConversationPanel({
  initialConversationId = null, initialSessionNumber = null, newSessionTopicId, userId,
  newSessionDurationMinutes = defaultConversationDurationMinutes, autoDifficulty, onAutoDifficultyChange,
}: ConversationPanelProps) {
  const { t } = useI18n();
  const desktop = useIsDesktopLayout();
  const online = useOnlineStatus();
  const [sessions, setSessions] = useState<SessionOption[]>([]);
  const [sessionTotal, setSessionTotal] = useState(0);
  const [sessionCursor, setSessionCursor] = useState<string | null>(null);
  const [loadingMoreSessions, setLoadingMoreSessions] = useState(false);
  const [sessionListError, setSessionListError] = useState(false);
  const [conversation, setConversation] = useState<Conversation | null>(null);
  const [input, setInput] = useState('');
  const [pending, setPending] = useState<SendTurn | null>(null);
  const [busy, setBusy] = useState(true);
  const [messageKey, setMessageKey] = useState<TranslationKey | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [recording, setRecording] = useState<Recording | null>(null);
  const [seconds, setSeconds] = useState(0);
  const [audioBusy, setAudioBusy] = useState(false);
  const [audioError, setAudioError] = useState<TranslationKey | null>(null);
  /** Lý do micro không dùng được, tách khỏi lỗi tải bản ghi. */
  const [micError, setMicError] = useState<RecordingErrorCode | null>(null);
  /** Lỗi của lượt đang chờ gửi lại, hiện ngay dưới nội dung người dùng. */
  const [sendError, setSendError] = useState<TranslationKey | null>(null);
  const [uploadSeconds, setUploadSeconds] = useState(0);
  const [pendingAudio, setPendingAudio] = useState<{ turnId: string; blob: Blob; seconds: number } | null>(null);
  const [ending, setEnding] = useState(false);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [feedbackError, setFeedbackError] = useState<TranslationKey | null>(null);
  /** Buổi đã kết thúc: mặc định xem nhận xét, người dùng có thể mở lại bản chép lời. */
  const [showTranscript, setShowTranscript] = useState(false);
  const controller = useRef<AbortController | null>(null);
  const moreSessions = useRef<AbortController | null>(null);
  // Chỉ dùng ID mở từ Lịch sử cho lần tải đầu; các lần "Tải lại" sau đó mở buổi gần nhất.
  const startupId = useRef(initialConversationId);
  const startupNumber = useRef(initialSessionNumber);
  const audioController = useRef<AbortController | null>(null);
  const recordingRef = useRef<Recording | null>(null);
  const secondsRef = useRef(0);
  const inFlight = useRef(false);
  const speech = useSpeechPlayback(conversation?.id ?? null);
  const translations = useTurnTranslations(conversation);
  const { difficulty, topic } = useConversationSettings({
    conversation, signal: controller.current?.signal ?? null,
    setConversation, setSessions, setPending, setInput, setMessageKey,
  });
  const autoDifficultyPreference = useAutoDifficultyPreference({ initial: autoDifficulty, onSaved: (value) => onAutoDifficultyChange?.(value), setMessageKey });
  const autoNotice = useAutoDifficultyNotice({ setConversation, setSessions, undo: difficulty.change });
  const view = viewState(conversation, ending, feedbackError, showTranscript);
  // Buổi đã kết thúc thì chỉ xem; buổi đang mở hiện đồng hồ theo mốc đã lưu trên server.
  const timerState = practiceTimerState(conversation, view.locked);
  const timer = usePracticeTimer(timerState.sessionId, timerState.duration, timerState.active, timerState.ended);

  useEffect(() => {
    const active = new AbortController();
    controller.current = active;
    inFlight.current = true;
    setBusy(true);
    setLoadingMoreSessions(false);
    setSessionListError(false);
    void listConversations(active.signal).then(async (page) => {
      const items = page.items;
      const options: SessionOption[] = items.map((item, index) => ({ ...item, number: page.total - index }));
      const startupNumberValue = startupNumber.current;
      // Đặt danh sách buổi ngay khi trang đầu về, để lỗi đọc chi tiết không làm mất danh sách.
      if (!active.signal.aborted) {
        setSessions(options); setSessionTotal(page.total); setSessionCursor(page.nextCursor); setSessionListError(false);
      }
      const targetId = startupId.current ?? items[0]?.id;
      const latest = targetId ? await readConversation(targetId, active.signal) : null;
      const retry = retryTurnOf(latest);
      if (active.signal.aborted) return;
      // Buổi quá cũ có thể nằm ngoài trang đầu; thêm vào bộ chọn để không hiện ô trống.
      const merged = latest && !options.some((item) => item.id === latest.id) ? [...options, {
        id: latest.id, createdAt: latest.createdAt, topic: latest.topic, topicTitle: latest.topicTitle,
        endedAt: latest.endedAt, durationMinutes: latest.durationMinutes, difficulty: latest.difficulty, turnCount: latest.turns.length,
        feedbackStatus: latest.feedback?.status ?? null, number: startupNumberValue ?? page.total + 1,
      }] : options;
      setSessions(merged);
      setConversation(latest); setMessageKey(null);
      setPending(retry); setInput(retry?.input ?? ''); setSendError(retry ? 'practice.sendFailed' : null);
      setPendingAudio(null); setAudioError(null); setMicError(null); setUploadSeconds(0);
      setShowTranscript(false); setConfirmEnd(false); setFeedbackError(null);
    }).catch((error: unknown) => {
      if (!active.signal.aborted) {
        if (error instanceof ConversationRequestError && error.status === 401) {
          setConversation(null); setSessions([]); setPending(null); setInput(''); setSendError(null);
          setMessageKey('auth.sessionExpired');
        } else {
          setMessageKey(isOnline() ? 'conversationError.loadFailed' : 'conversationError.offline');
        }
      }
    }).finally(() => {
      if (!active.signal.aborted) {
        startupId.current = null;
        startupNumber.current = null;
        setBusy(false);
        inFlight.current = false;
      }
    });
    return () => { active.abort(); moreSessions.current?.abort(); };
  }, [attempt]);

  useEffect(() => { recordingRef.current = recording; }, [recording]);
  useEffect(() => () => {
    // Rời trang khi đang ghi hoặc đang tải âm thanh: dừng micro/kết nối, dữ liệu không được gửi tiếp.
    recordingRef.current?.cancel();
    audioController.current?.abort();
  }, []);

  async function operate(action: (signal: AbortSignal) => Promise<void>) {
    if (inFlight.current || !controller.current) return;
    const signal = controller.current.signal;
    inFlight.current = true;
    setBusy(true);
    setMessageKey(null);
    try { await action(signal); }
    catch (error) {
      if (!signal.aborted) {
        if (error instanceof ConversationRequestError && error.status === 401) {
          setConversation(null); setSessions([]); setPending(null); setInput('');
          setMessageKey('auth.sessionExpired');
        } else if (error instanceof ConversationRequestError && error.status === 429) {
          setMessageKey('conversationError.quota');
        } else if (!isOnline()) {
          setMessageKey('practice.offline');
        } else {
          setMessageKey('conversationError.generic');
        }
      }
    } finally {
      if (!signal.aborted) { setBusy(false); inFlight.current = false; }
    }
  }

  async function finish(action: 'end' | 'retry') {
    if (!conversation || inFlight.current || !controller.current) return;
    const sessionId = conversation.id;
    const signal = controller.current.signal;
    inFlight.current = true;
    setBusy(true);
    setEnding(true);
    setConfirmEnd(false);
    setFeedbackError(null);
    setMessageKey(null);
    try {
      const result = action === 'end'
        ? await endConversation(sessionId, signal)
        : await retryConversationFeedback(sessionId, signal);
      if (!signal.aborted) {
        setConversation((current) => current && current.id === result.id
          ? { ...current, endedAt: result.endedAt, feedback: result.feedback }
          : current);
      }
    } catch (error) {
      if (!signal.aborted) {
        if (error instanceof ConversationRequestError && error.status === 401) {
          setConversation(null); setSessions([]); setPending(null); setInput(''); setPendingAudio(null);
          setSendError(null); setMessageKey('auth.sessionExpired');
        } else {
          setFeedbackError('feedbackError.endFailed');
        }
      }
    } finally {
      if (!signal.aborted) { setBusy(false); setEnding(false); inFlight.current = false; }
    }
  }

  function createNew() {
    setConfirmEnd(false); setFeedbackError(null);
    const topicId = newSessionTopicId;
    if (!topicId) {
      setMessageKey('practice.topicUnavailable');
      return;
    }
    void operate(async (signal) => {
      const created = await createConversation(signal, topicId, newSessionDurationMinutes);
      if (!signal.aborted) {
        setSessions([{ ...created, turnCount: 0, feedbackStatus: null, number: sessionTotal + 1 }, ...sessions]); setSessionTotal((value) => value + 1); setConversation({ ...created, turns: [], feedback: null, note: null }); setInput('');
        setPending(null); setSendError(null); setPendingAudio(null); setAudioError(null); setMicError(null);
        setShowTranscript(false); setConfirmEnd(false); setFeedbackError(null); autoNotice.clear();
      }
    });
  }

  function reload() {
    setPending(null); setSendError(null); setInput(''); setPendingAudio(null); setAudioError(null); setMicError(null);
    setConfirmEnd(false); setFeedbackError(null); autoNotice.clear(); setAttempt((value) => value + 1);
  }

  /** Đọc trang buổi cũ hơn bằng con trỏ; lỗi không xóa danh sách đã tải. */
  function loadMoreSessions() {
    if (!sessionCursor || loadingMoreSessions) return;
    moreSessions.current?.abort();
    const active = new AbortController();
    moreSessions.current = active;
    setLoadingMoreSessions(true);
    setSessionListError(false);
    void listConversations(active.signal, { cursor: sessionCursor }).then((page) => {
      if (active.signal.aborted) return;
      setSessions((current) => {
        const seen = new Set(current.map((item) => item.id));
        const added = page.items.map((item, index) => ({ ...item, number: page.total - (current.length + index) }));
        return [...current, ...added.filter((item) => !seen.has(item.id))];
      });
      setSessionTotal(page.total);
      setSessionCursor(page.nextCursor);
      setLoadingMoreSessions(false);
    }).catch((error: unknown) => {
      if (active.signal.aborted) return;
      setLoadingMoreSessions(false);
      if (error instanceof ConversationRequestError && error.status === 401) {
        setConversation(null); setSessions([]); setPending(null); setInput(''); setSendError(null);
        setMessageKey('auth.sessionExpired');
        return;
      }
      setSessionListError(true);
    });
  }

  function openSession(id: string) {
    setConfirmEnd(false); setFeedbackError(null);
    void operate(async (signal) => {
      const value = await readConversation(id, signal);
      if (!signal.aborted) {
        // Giữ nội dung đang gõ để không mất bản nháp khi đổi buổi; bỏ lượt chờ và âm thanh của buổi cũ.
        const retry = retryTurnOf(value);
        setConversation(value); setPending(retry); setSendError(retry ? 'practice.sendFailed' : null);
        if (retry) setInput(retry.input);
        setPendingAudio(null); setAudioError(null); setMicError(null); setShowTranscript(false);
        setConfirmEnd(false); setFeedbackError(null); autoNotice.clear();
      }
    });
  }

  function prepareRetry(turn: Turn) {
    setPending({ turnId: turn.turnId, input: turn.input }); setInput(turn.input); setSendError(null);
  }

  function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!online) {
      setMessageKey('practice.offline');
      return;
    }
    if (!conversation || conversation.endedAt || !input.trim() || recording || pendingAudio) return;
    const turn = pending ?? { turnId: crypto.randomUUID(), input: input.trim() };
    void operate(async (signal) => {
      setPending(turn);
      setSendError(null);
      try {
        const result = await sendConversationTurn(conversation.id, turn, signal);
        if (signal.aborted) return;
        autoNotice.applyTurnResult(conversation.id, result);
        if (result.status === 'replied') { setPending(null); setSendError(null); setInput(''); }
        else if (result.status === 'unknown') {
          // Không gửi lại cùng ID: có thể lần trước đã được xử lý và tính phí. Giữ nội dung để gửi như tin mới.
          setPending(null); setSendError(null);
          setMessageKey('conversationError.unknown');
        } else {
          // Lượt đã lưu ở trạng thái failed: gửi lại đúng turnId, không tạo lượt mới.
          setSendError('conversationError.noAnswer');
        }
      } catch (error) {
        if (signal.aborted) return;
        if (error instanceof ConversationRequestError && error.status === 401) {
          setConversation(null); setSessions([]); setPending(null); setInput(''); setSendError(null);
          setMessageKey('auth.sessionExpired');
        } else {
          setSendError(error instanceof ConversationRequestError && error.status === 429
            ? 'conversationError.quota'
            : 'practice.sendFailed');
        }
      }
    });
  }

  async function beginRecording() {
    if (!online) {
      setMessageKey('practice.offline');
      return;
    }
    if (!conversation || conversation.endedAt || recording || pendingAudio) return;
    setAudioError(null);
    setMicError(null);
    setMessageKey(null);
    try {
      const active = await startAudioRecording((value) => { secondsRef.current = value; setSeconds(value); });
      recordingRef.current = active;
      setRecording(active);
      void active.done.then(async (blob) => {
        const recorded = Math.max(1, secondsRef.current);
        setRecording(null);
        setSeconds(0);
        secondsRef.current = 0;
        if (blob) await uploadAudio(blob, crypto.randomUUID(), recorded);
      }).catch((error: unknown) => {
        setRecording(null);
        setSeconds(0);
        setAudioError(error instanceof RecordingError ? RECORDING_MESSAGES[error.code] : 'recordingError.failed');
      });
    } catch (error) {
      setMicError(error instanceof RecordingError ? error.code : 'failed');
    }
  }

  function stopRecording() {
    recording?.stop();
  }

  function cancelRecording() {
    recording?.cancel(); setRecording(null); setSeconds(0); setAudioError('practice.recordingCanceled');
  }

  async function uploadAudio(blob: Blob, turnId: string, seconds: number) {
    if (!conversation) return;
    const sessionId = conversation.id;
    const upload = new AbortController();
    audioController.current = upload;
    setAudioBusy(true);
    setAudioError(null);
    setMessageKey(null);
    setUploadSeconds(seconds);
    try {
      const result = await sendConversationAudio(sessionId, turnId, blob, seconds, upload.signal);
      if (upload.signal.aborted) return;
      autoNotice.applyTurnResult(sessionId, result);
      setPendingAudio(null);
      const audioKey = AUDIO_RESULTS[result.status];
      setMessageKey(audioKey === undefined ? 'conversationError.audioNoAnswer' : audioKey);
    } catch (error) {
      if (upload.signal.aborted) return;
      if (error instanceof ConversationRequestError && error.status === 401) {
        setConversation(null); setSessions([]); setPending(null); setInput(''); setPendingAudio(null);
        setMessageKey('auth.sessionExpired');
      } else {
        const failure = error instanceof ConversationRequestError ? AUDIO_FAILURES[error.status] : undefined;
        setAudioError(failure?.error ?? 'conversationError.audioFailed');
        setPendingAudio(failure?.retry ?? true ? { turnId, blob, seconds } : null);
      }
    } finally {
      audioController.current = null;
      setAudioBusy(false);
      setUploadSeconds(0);
    }
  }

  /** Hủy request tải bản ghi; không giữ trạng thái treo và không gửi tiếp. */
  function cancelAudioUpload() {
    audioController.current?.abort();
  }

  function resendAudio() {
    if (!pendingAudio) return;
    void uploadAudio(pendingAudio.blob, pendingAudio.turnId, pendingAudio.seconds);
  }

  function discardAudio() {
    setPendingAudio(null); setAudioError('practice.audioDiscarded');
  }

  // Màn nhận xét thay thế bản chép lời (và hộp xác nhận vừa đóng): đưa focus về tiêu đề
  // để bàn phím/trình đọc màn hình biết ngữ cảnh mới thay vì rơi về body.
  useEffect(() => {
    if (view.feedbackView) document.getElementById('conversation-title')?.focus();
  }, [view.feedbackView]);

  function practiceStatusText() {
    return practiceStatus(view.locked, online, busy, audioBusy, conversation !== null, newSessionTopicId !== null,
      sendError === 'practice.sendFailed' && pending !== null, t);
  }

  const failedTurn = conversation?.turns.find((turn) => turn.status === 'failed' || turn.status === 'transcribed');
  const textDisabled = textInputDisabled(view.locked, busy, !!pending, !!failedTurn, !!recording, audioBusy, !!pendingAudio, online);
  const submitDisabled = submitButtonDisabled(view.locked, busy, audioBusy, !!recording, !!pendingAudio, online);
  const pendingTurn = pendingTurnOf(pending, conversation);

  function updateNote(note: Conversation['note']) {
    setConversation((current) => current && current.id === conversation?.id ? { ...current, note } : current);
  }

  const layout = desktop ? 'desktop' : 'mobile';
  const sessionsAreDisabled = sessionsLocked(busy, pending !== null, recording !== null, audioBusy, ending);
  const header = (
    <PracticeHeader sessions={sessions} conversation={conversation} status={practiceStatusText()} busy={busy}
      mode={view.feedbackView ? 'feedback' : 'practice'} variant={layout}
      audioBusy={audioBusy} pending={!!pending} recording={!!recording} ended={view.locked} ending={ending}
      topicReady={newSessionTopicId !== null}
      difficulty={difficulty.value} difficultySaving={difficulty.saving}
      autoAdjust={autoDifficultyPreference.enabled} autoAdjustSaving={autoDifficultyPreference.saving} onAutoAdjustChange={autoDifficultyPreference.change}
      autoAdjusted={autoNotice.autoAdjusted} onUndoAutoDifficulty={autoNotice.undoAutoAdjust}
      onChangeDifficulty={difficulty.change} topicSaving={topic.saving} onChangeTopic={topic.change}
      onCreate={createNew} onReload={reload} onOpenSession={openSession} onEnd={() => setConfirmEnd(true)} />
  );
  const body = (
    <PracticeBody conversation={conversation} message={messageKey} busy={busy} audioBusy={audioBusy} recording={recording}
      pending={!!pending} ending={ending} locked={view.locked} feedbackError={feedbackError} feedbackView={view.feedbackView}
      backToFeedback={view.backToFeedback} sendError={sendError} pendingTurn={pendingTurn}
      uploadSeconds={audioBusy ? uploadSeconds : null} speech={speech} translations={translations} confirmEnd={confirmEnd}
      onCancelEnd={() => setConfirmEnd(false)} onConfirmEnd={() => { void finish('end'); }}
      onShowTranscript={() => setShowTranscript(true)} onShowFeedback={() => setShowTranscript(false)}
      onRetryFeedback={() => { void finish('retry'); }} onCheckFeedback={() => { void finish('end'); }}
      onNoteChange={updateNote} onPlay={(turnId) => { void speech.playSpeech(turnId); }}
      onTranslate={translations.toggleTranslation} onPrepareRetry={prepareRetry} userId={userId} />
  );
  const dock = (
    <PracticeDock conversation={conversation} locked={view.locked} variant={layout} message={messageKey} input={input}
      pending={!!pending} busy={busy} textDisabled={textDisabled} submitDisabled={submitDisabled} offline={!online}
      recording={recording} seconds={seconds} audioBusy={audioBusy} pendingAudio={pendingAudio} audioError={audioError}
      micError={micError} onChangeInput={setInput} onSubmit={send} onNoteChange={updateNote}
      onStart={() => { void beginRecording(); }} onStop={stopRecording} onCancel={cancelRecording}
      onResend={resendAudio} onDiscard={discardAudio} onCancelUpload={cancelAudioUpload} />
  );
  const player = (
    <audio ref={speech.player} hidden onEnded={speech.onPlayerEnded} onError={speech.onPlayerError}
      onLoadedMetadata={speech.onPlayerMetadata} onTimeUpdate={speech.onPlayerTimeUpdate} />
  );

  return (
    <section className={`practice${desktop ? ' practice-desktop' : ''}`} aria-labelledby="conversation-title" aria-busy={busy}>
      {!online && <PracticeOfflineBanner />}

      {desktop ? (
        <div className="practice-layout">
          <PracticeSessions sessions={sessions} currentConversation={conversation} disabled={sessionsAreDisabled}
            nextCursor={sessionCursor} loadingMore={loadingMoreSessions} loadMoreError={sessionListError}
            onOpenSession={openSession} onLoadMore={loadMoreSessions} />
          <div className="practice-main-column">
            {header}
            <PracticeTimerArea timer={timer} visible={timerState.active} recording={recording !== null}
              audioBusy={audioBusy} locked={view.locked} onEnd={() => setConfirmEnd(true)} />
            {body}
            {dock}
          </div>
          <PracticeSide conversation={conversation} onNoteChange={updateNote} />
        </div>
      ) : (
        <>
          {header}
          <PracticeTimerArea timer={timer} visible={timerState.active} recording={recording !== null}
            audioBusy={audioBusy} locked={view.locked} onEnd={() => setConfirmEnd(true)} />
          {body}
          {dock}
        </>
      )}

      {player}
    </section>
  );
}
