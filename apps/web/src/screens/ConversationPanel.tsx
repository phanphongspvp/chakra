import { useEffect, useRef, useState, type FormEvent } from 'react';
import { hintsByTopicId, type Conversation, type ConversationListItem, type SendTurn, type Turn } from '@companion/shared';
import {
  ConversationRequestError, createConversation, endConversation, listConversations, readConversation, retryConversationFeedback,
  sendConversationAudio, sendConversationTurn, speakConversationTurn,
} from '../lib/conversations';
import { RecordingError, startAudioRecording, type Recording, type RecordingErrorCode } from '../lib/audio-recorder';
import { ConversationComposer } from '../components/ConversationComposer';
import { ConversationHints } from '../components/ConversationHints';
import { ConversationTranscript, type SpeechMeta } from '../components/ConversationTranscript';
import { PracticeEndPanel } from '../components/PracticeEndPanel';
import { PracticeHeader } from '../components/PracticeHeader';
import { SessionNote } from '../components/SessionNote';
import { VoiceRecorder } from '../components/VoiceRecorder';
import { PracticeAlerts, PracticeIdleState } from '../components/PracticeStates';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { readAudioPeaks } from '../lib/audio-peaks';
import { isOnline } from '../lib/network';
import { useI18n } from '../i18n/useI18n';
import type { TranslationKey } from '../i18n/dictionary';

const RECORDING_MESSAGES: Record<RecordingErrorCode, TranslationKey> = {
  denied: 'recordingError.denied',
  missing: 'recordingError.missing',
  unsupported: 'recordingError.unsupported',
  failed: 'recordingError.failed',
};

const SPEECH_ERRORS: Record<number, TranslationKey> = {
  401: 'speechError.unauthorized',
  409: 'speechError.conflict',
  410: 'speechError.gone',
  429: 'speechError.quota',
  502: 'speechError.provider',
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

/** Thêm lượt trả về vào đúng buổi đang mở; buổi khác thì giữ nguyên. */
function withTurn(current: Conversation | null, sessionId: string, result: Turn): Conversation | null {
  if (!current || current.id !== sessionId) return current;
  const exists = current.turns.some((item) => item.turnId === result.turnId);
  return {
    ...current,
    turns: exists ? current.turns.map((item) => item.turnId === result.turnId ? result : item) : [...current.turns, result],
  };
}

function textInputDisabled(ended: boolean, busy: boolean, pending: boolean, failed: boolean, recording: boolean, audioBusy: boolean, pendingAudio: boolean) {
  return ended || busy || pending || failed || recording || audioBusy || pendingAudio;
}

function submitButtonDisabled(ended: boolean, busy: boolean, audioBusy: boolean, recording: boolean, pendingAudio: boolean) {
  return ended || busy || audioBusy || recording || pendingAudio;
}

type ConversationPanelProps = {
  /** Mở đúng buổi được chọn từ Lịch sử; để trống thì mở buổi gần nhất. */
  initialConversationId?: string | null;
  /** Số thứ tự của buổi được chọn, dùng khi buổi đó nằm ngoài trang đầu. */
  initialSessionNumber?: number | null;
  /** Chủ đề cho buổi tạo mới tại đây; `null` khi chưa có gợi ý hôm nay. */
  newSessionTopicId: string | null;
};

type SessionOption = ConversationListItem & { number: number };

export function ConversationPanel({ initialConversationId = null, initialSessionNumber = null, newSessionTopicId }: ConversationPanelProps) {
  const { t } = useI18n();
  const online = useOnlineStatus();
  const [sessions, setSessions] = useState<SessionOption[]>([]);
  const [sessionTotal, setSessionTotal] = useState(0);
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
  const [pendingAudio, setPendingAudio] = useState<{ turnId: string; blob: Blob; seconds: number } | null>(null);
  const [ending, setEnding] = useState(false);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [feedbackError, setFeedbackError] = useState<TranslationKey | null>(null);
  const controller = useRef<AbortController | null>(null);
  // Chỉ dùng ID mở từ Lịch sử cho lần tải đầu; các lần "Tải lại" sau đó mở buổi gần nhất.
  const startupId = useRef(initialConversationId);
  const startupNumber = useRef(initialSessionNumber);
  const audioController = useRef<AbortController | null>(null);
  const recordingRef = useRef<Recording | null>(null);
  const secondsRef = useRef(0);
  const inFlight = useRef(false);
  const [speech, setSpeech] = useState<{ turnId: string; state: 'loading' | 'playing' } | null>(null);
  const [speechError, setSpeechError] = useState<{ turnId: string; key: TranslationKey } | null>(null);
  const [speechMeta, setSpeechMeta] = useState<Record<string, SpeechMeta>>({});
  const [speechProgress, setSpeechProgress] = useState(0);
  const speechUrls = useRef(new Map<string, string>());
  const speechController = useRef<AbortController | null>(null);
  const playingTurn = useRef<string | null>(null);
  const player = useRef<HTMLAudioElement | null>(null);
  const previousConversationId = useRef<string | null | undefined>(undefined);

  useEffect(() => {
    const active = new AbortController();
    controller.current = active;
    inFlight.current = true;
    setBusy(true);
    void listConversations(active.signal).then(async (page) => {
      const items = page.items;
      const targetId = startupId.current ?? items[0]?.id;
      const latest = targetId ? await readConversation(targetId, active.signal) : null;
      const options: SessionOption[] = items.map((item, index) => ({ ...item, number: page.total - index }));
      // Buổi quá cũ có thể nằm ngoài trang đầu; thêm vào bộ chọn để không hiện ô trống.
      if (latest && !options.some((item) => item.id === latest.id)) {
        options.push({
          id: latest.id, createdAt: latest.createdAt, topic: latest.topic, topicTitle: latest.topicTitle,
          endedAt: latest.endedAt, turnCount: latest.turns.length,
          feedbackStatus: latest.feedback?.status ?? null, number: startupNumber.current ?? page.total + 1,
        });
      }
      if (!active.signal.aborted) {
        setSessions(options); setSessionTotal(page.total); setConversation(latest); setMessageKey(null);
        setConfirmEnd(false); setFeedbackError(null);
      }
    }).catch((error: unknown) => {
      if (!active.signal.aborted) {
        if (error instanceof ConversationRequestError && error.status === 401) {
          setConversation(null); setSessions([]); setPending(null); setInput('');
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
    return () => active.abort();
  }, [attempt]);

  useEffect(() => { recordingRef.current = recording; }, [recording]);
  // Chỉ bỏ âm thanh đã tải khi thật sự chuyển sang buổi khác. Lần đầu mở buổi (null → id)
  // không có âm thanh cũ, và không được hủy yêu cầu TTS vừa bắt đầu trong cùng nhịp.
  useEffect(() => {
    const currentId = conversation?.id ?? null;
    if (previousConversationId.current === currentId) return;
    if (previousConversationId.current) clearSpeech();
    previousConversationId.current = currentId;
  }, [conversation?.id]);
  useEffect(() => () => {
    // Rời trang khi đang ghi, đang gửi hoặc đang phát: dừng micro/kết nối/âm thanh, dữ liệu không được gửi tiếp.
    recordingRef.current?.cancel();
    audioController.current?.abort();
    speechController.current?.abort();
    stopPlayer();
    for (const url of speechUrls.current.values()) URL.revokeObjectURL(url);
    speechUrls.current.clear();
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
          setMessageKey('auth.sessionExpired');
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
      const created = await createConversation(signal, topicId);
      if (!signal.aborted) {
        setSessions([{ ...created, turnCount: 0, feedbackStatus: null, number: sessionTotal + 1 }, ...sessions]); setSessionTotal((value) => value + 1); setConversation({ ...created, turns: [], feedback: null, note: null }); setInput('');
        setPending(null); setPendingAudio(null); setAudioError(null); setConfirmEnd(false); setFeedbackError(null);
      }
    });
  }

  function reload() {
    setPending(null); setInput(''); setPendingAudio(null); setAudioError(null);
    setConfirmEnd(false); setFeedbackError(null); setAttempt((value) => value + 1);
  }

  function openSession(id: string) {
    setConfirmEnd(false); setFeedbackError(null);
    void operate(async (signal) => {
      const value = await readConversation(id, signal);
      if (!signal.aborted) {
        // Giữ nội dung đang gõ để không mất bản nháp khi đổi buổi; bỏ lượt chờ và âm thanh của buổi cũ.
        setConversation(value); setPending(null); setPendingAudio(null); setAudioError(null);
        setConfirmEnd(false); setFeedbackError(null);
      }
    });
  }

  function prepareRetry(turn: Turn) {
    setPending({ turnId: turn.turnId, input: turn.input }); setInput(turn.input);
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
      const result = await sendConversationTurn(conversation.id, turn, signal);
      if (signal.aborted) return;
      setConversation((current) => withTurn(current, conversation.id, result));
      if (result.status === 'replied') { setPending(null); setInput(''); }
      else if (result.status === 'unknown') {
        // Không gửi lại cùng ID: có thể lần trước đã được xử lý và tính phí. Giữ nội dung để gửi như tin mới.
        setPending(null);
        setMessageKey('conversationError.unknown');
      }
      else setMessageKey('conversationError.noAnswer');
    });
  }

  async function beginRecording() {
    if (!online) {
      setMessageKey('practice.offline');
      return;
    }
    if (!conversation || conversation.endedAt || recording || pendingAudio) return;
    setAudioError(null);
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
      setAudioError(error instanceof RecordingError ? RECORDING_MESSAGES[error.code] : 'recordingError.failed');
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
    try {
      const result = await sendConversationAudio(sessionId, turnId, blob, seconds, upload.signal);
      if (upload.signal.aborted) return;
      setConversation((current) => withTurn(current, sessionId, result));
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
    }
  }

  function resendAudio() {
    if (!pendingAudio) return;
    void uploadAudio(pendingAudio.blob, pendingAudio.turnId, pendingAudio.seconds);
  }

  function discardAudio() {
    setPendingAudio(null); setAudioError('practice.audioDiscarded');
  }

  // Chỉ gọi pause() khi đã gán nguồn: tránh lỗi "not implemented" ở môi trường kiểm thử.
  function stopPlayer() {
    const audio = player.current;
    if (audio?.src) audio.pause();
  }

  function clearSpeech() {
    speechController.current?.abort();
    stopPlayer();
    for (const url of speechUrls.current.values()) URL.revokeObjectURL(url);
    speechUrls.current.clear();
    playingTurn.current = null;
    setSpeech(null);
    setSpeechError(null);
    setSpeechMeta({});
    setSpeechProgress(0);
  }

  function speechLabel(turnId: string) {
    if (speech?.turnId === turnId) {
      if (speech.state === 'loading') return t('practice.speechLoading');
      if (speech.state === 'playing') return t('practice.speechStop');
    }
    return speechUrls.current.has(turnId) ? t('practice.speechReplay') : t('practice.speechPlay');
  }

  function saveDuration(turnId: string, duration: number) {
    setSpeechMeta((current) => current[turnId]?.duration != null
      ? current
      : { ...current, [turnId]: { duration, peaks: current[turnId]?.peaks ?? null } });
  }

  async function startPlayback(turnId: string, url: string) {
    const audio = player.current;
    if (!audio) return;
    playingTurn.current = turnId;
    setSpeechProgress(0);
    audio.src = url;
    try {
      await audio.play();
      setSpeech({ turnId, state: 'playing' });
    } catch {
      // Trình duyệt chặn phát (ví dụ chưa có thao tác người dùng): câu trả lời văn bản vẫn còn nguyên.
      playingTurn.current = null;
      setSpeech(null);
      setSpeechError({ turnId, key: 'speechError.playbackBlocked' });
    }
  }

  async function playSpeech(turnId: string) {
    setSpeechError(null);
    if (speech?.turnId === turnId) {
      if (speech.state === 'playing') { stopPlayer(); setSpeech(null); setSpeechProgress(0); playingTurn.current = null; return; }
      if (speech.state === 'loading') return;
    } else {
      stopPlayer();
      playingTurn.current = null;
      setSpeech(null);
      setSpeechProgress(0);
    }
    // Đã tải trong phiên này: phát lại ngay, không gọi máy chủ.
    const cached = speechUrls.current.get(turnId);
    if (cached) { await startPlayback(turnId, cached); return; }
    if (!conversation) return;
    const sessionId = conversation.id;
    speechController.current?.abort();
    const request = new AbortController();
    speechController.current = request;
    setSpeech({ turnId, state: 'loading' });
    try {
      const audio = await speakConversationTurn(sessionId, turnId, request.signal);
      if (request.signal.aborted) return;
      const url = URL.createObjectURL(audio);
      speechUrls.current.set(turnId, url);
      // Đọc thời lượng/biên độ thật; lỗi giải mã chỉ làm hiện thanh tiến trình đơn giản.
      void readAudioPeaks(audio).then((peaks) => {
        if (peaks && !request.signal.aborted) {
          setSpeechMeta((current) => ({ ...current, [turnId]: { duration: peaks.duration, peaks: peaks.peaks } }));
        }
      });
      await startPlayback(turnId, url);
    } catch (error) {
      if (request.signal.aborted) return;
      playingTurn.current = null;
      setSpeech(null);
      const status = error instanceof ConversationRequestError ? error.status : 0;
      const key = !isOnline() ? 'speechError.offline' : SPEECH_ERRORS[status] ?? 'speechError.generic';
      setSpeechError({ turnId, key });
    } finally {
      if (speechController.current === request) speechController.current = null;
    }
  }

  function handleTimeUpdate() {
    const audio = player.current;
    if (!audio || !Number.isFinite(audio.duration) || audio.duration <= 0) return;
    setSpeechProgress(Math.min(1, audio.currentTime / audio.duration));
  }

  function handleMetadata() {
    const audio = player.current;
    const turnId = playingTurn.current;
    if (!audio || !turnId || !Number.isFinite(audio.duration) || audio.duration <= 0) return;
    saveDuration(turnId, audio.duration);
  }

  function handlePlayerEnded() {
    playingTurn.current = null;
    setSpeech(null);
    setSpeechProgress(0);
  }

  function handlePlayerError() {
    if (speech) setSpeechError({ turnId: speech.turnId, key: 'speechError.playFailed' });
    playingTurn.current = null;
    setSpeech(null);
    setSpeechProgress(0);
  }

  function practiceStatus() {
    if (ending) return t('practice.ending');
    if (busy) return t('practice.statusBusy');
    if (conversation?.endedAt) return t('practice.ended');
    if (audioBusy) return t('practice.statusAudioBusy');
    if (conversation) return t('practice.statusReady');
    return newSessionTopicId === null ? t('practice.topicUnavailable') : t('practice.statusNoSession');
  }

  const ended = conversation?.endedAt != null;
  const failed = conversation?.turns.find((turn) => turn.status === 'failed' || turn.status === 'transcribed');
  const textDisabled = textInputDisabled(ended, busy, !!pending, !!failed, !!recording, audioBusy, !!pendingAudio);
  const submitDisabled = submitButtonDisabled(ended, busy, audioBusy, !!recording, !!pendingAudio) || !online;
  const bodyAlerts = !conversation || ended;
  return (
    <section className="practice" aria-labelledby="conversation-title" aria-busy={busy}>
      <PracticeHeader sessions={sessions} conversation={conversation} status={practiceStatus()} busy={busy}
        audioBusy={audioBusy} pending={!!pending} recording={!!recording} ended={ended} ending={ending}
        topicReady={newSessionTopicId !== null}
        onCreate={createNew} onReload={reload} onOpenSession={openSession} onEnd={() => setConfirmEnd(true)} />

      <div className="practice-body">
        {bodyAlerts && <PracticeAlerts message={messageKey} online={online} />}

        <PracticeEndPanel conversation={conversation} confirmEnd={confirmEnd} ending={ending} feedbackError={feedbackError}
          onCancel={() => setConfirmEnd(false)} onConfirm={() => { void finish('end'); }}
          onRetry={() => { void finish('retry'); }} onCheck={() => { void finish('end'); }} />

        {conversation ? (
          <ConversationTranscript key={conversation.id} turns={conversation.turns} busy={busy} pending={!!pending} audioBusy={audioBusy}
            recording={!!recording} speech={speech} speechError={speechError} speechMeta={speechMeta} speechProgress={speechProgress}
            speechLabel={speechLabel} onPlay={(turnId) => { void playSpeech(turnId); }} onPrepareRetry={prepareRetry} />
        ) : (
          busy && <PracticeIdleState />
        )}

        <p className="practice-note">{t('practice.note')}</p>
      </div>

      {conversation && !ended && (
        <div className="practice-dock">
          <PracticeAlerts message={messageKey} online={online} />

          <VoiceRecorder recording={recording} seconds={seconds} audioBusy={audioBusy} pendingAudio={pendingAudio}
            audioError={audioError} busy={busy} pending={!!pending} offline={!online} onStart={() => { void beginRecording(); }}
            onStop={stopRecording} onCancel={cancelRecording} onResend={resendAudio} onDiscard={discardAudio} />

          <ConversationComposer input={input} pending={!!pending} textDisabled={textDisabled} submitDisabled={submitDisabled}
            onChange={setInput} onSubmit={send} />

          <div className="dock-actions">
            <ConversationHints key={conversation.id} hints={hintsByTopicId(conversation.topic)} />
            <SessionNote
              key={conversation.id}
              conversationId={conversation.id}
              note={conversation.note}
              onChange={(note) => setConversation((current) => current && current.id === conversation.id ? { ...current, note } : current)}
            />
          </div>
        </div>
      )}

      <audio ref={player} hidden onEnded={handlePlayerEnded} onError={handlePlayerError}
        onLoadedMetadata={handleMetadata} onTimeUpdate={handleTimeUpdate} />
    </section>
  );
}
