import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { Conversation, ConversationSummary, SendTurn, Turn } from '@companion/shared';
import {
  ConversationRequestError, createConversation, listConversations, readConversation, sendConversationAudio, sendConversationTurn,
  speakConversationTurn,
} from '../lib/conversations';
import { MAX_AUDIO_SECONDS, RecordingError, startAudioRecording, type Recording, type RecordingErrorCode } from '../lib/audio-recorder';
import { HistoryIcon, MicIcon, PlayIcon, RetryIcon, StopIcon, TrashIcon } from '../components/icons';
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

type ConversationPanelProps = {
  /** Mở đúng buổi được chọn từ Lịch sử; để trống thì mở buổi gần nhất. */
  initialConversationId?: string | null;
};

export function ConversationPanel({ initialConversationId = null }: ConversationPanelProps) {
  const { t, formatDate } = useI18n();
  const [sessions, setSessions] = useState<ConversationSummary[]>([]);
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
  const controller = useRef<AbortController | null>(null);
  // Chỉ dùng ID mở từ Lịch sử cho lần tải đầu; các lần "Tải lại" sau đó mở buổi gần nhất.
  const startupId = useRef(initialConversationId);
  const audioController = useRef<AbortController | null>(null);
  const recordingRef = useRef<Recording | null>(null);
  const secondsRef = useRef(0);
  const inFlight = useRef(false);
  const [speech, setSpeech] = useState<{ turnId: string; state: 'loading' | 'playing' } | null>(null);
  const [speechError, setSpeechError] = useState<{ turnId: string; key: TranslationKey } | null>(null);
  const speechUrls = useRef(new Map<string, string>());
  const speechController = useRef<AbortController | null>(null);
  const player = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    const active = new AbortController();
    controller.current = active;
    inFlight.current = true;
    setBusy(true);
    void listConversations(active.signal).then(async (items) => {
      const targetId = startupId.current ?? items[0]?.id;
      const latest = targetId ? await readConversation(targetId, active.signal) : null;
      if (!active.signal.aborted) { setSessions(items); setConversation(latest); setMessageKey(null); }
    }).catch((error: unknown) => {
      if (!active.signal.aborted) {
        if (error instanceof ConversationRequestError && error.status === 401) {
          setConversation(null); setSessions([]); setPending(null); setInput('');
          setMessageKey('auth.sessionExpired');
        } else {
          setMessageKey('conversationError.loadFailed');
        }
      }
    }).finally(() => {
      if (!active.signal.aborted) {
        startupId.current = null;
        setBusy(false);
        inFlight.current = false;
      }
    });
    return () => active.abort();
  }, [attempt]);

  useEffect(() => { recordingRef.current = recording; }, [recording]);
  // Đổi buổi thì bỏ âm thanh đã tải của buổi trước.
  useEffect(() => { clearSpeech(); }, [conversation?.id]);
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
        } else {
          setMessageKey('conversationError.generic');
        }
      }
    } finally {
      if (!signal.aborted) { setBusy(false); inFlight.current = false; }
    }
  }

  function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!conversation || !input.trim() || recording || pendingAudio) return;
    const turn = pending ?? { turnId: crypto.randomUUID(), input: input.trim() };
    void operate(async (signal) => {
      setPending(turn);
      const result = await sendConversationTurn(conversation.id, turn, signal);
      if (signal.aborted) return;
      setConversation({ ...conversation, turns: conversation.turns.some((item) => item.turnId === result.turnId)
        ? conversation.turns.map((item) => item.turnId === result.turnId ? result : item)
        : [...conversation.turns, result] });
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
    if (!conversation || recording || pendingAudio) return;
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
      setConversation((current) => current && current.id === sessionId ? {
        ...current,
        turns: current.turns.some((item) => item.turnId === result.turnId)
          ? current.turns.map((item) => item.turnId === result.turnId ? result : item)
          : [...current.turns, result],
      } : current);
      setPendingAudio(null);
      if (result.status === 'replied') setMessageKey(null);
      else if (result.status === 'unknown') setMessageKey('conversationError.audioUnknown');
      else if (result.status === 'transcribed') setMessageKey('conversationError.transcribed');
      else setMessageKey('conversationError.audioNoAnswer');
    } catch (error) {
      if (upload.signal.aborted) return;
      if (error instanceof ConversationRequestError) {
        if (error.status === 401) {
          setConversation(null); setSessions([]); setPending(null); setInput(''); setPendingAudio(null);
          setMessageKey('auth.sessionExpired');
        } else if (error.status === 413) {
          setAudioError('conversationError.audioTooLarge');
          setPendingAudio(null);
        } else if (error.status === 415 || error.status === 400) {
          setAudioError('conversationError.audioInvalid');
          setPendingAudio(null);
        } else if (error.status === 422) {
          setAudioError('conversationError.audioNotRecognized');
          setPendingAudio(null);
        } else if (error.status === 409) {
          setAudioError('conversationError.audioDuplicate');
          setPendingAudio(null);
        } else if (error.status === 429) {
          setAudioError('conversationError.audioQuota');
          setPendingAudio({ turnId, blob, seconds });
        } else if (error.status === 503) {
          // 503 xảy ra trước khi có bản chép lời (file tạm, cơ sở dữ liệu, hủy khi chờ); gửi lại cùng lượt không tính phí trùng.
          setAudioError('conversationError.audioBusy');
          setPendingAudio({ turnId, blob, seconds });
        } else if (error.status === 502) {
          setAudioError('conversationError.audioProviderUnknown');
          setPendingAudio(null);
        } else {
          setAudioError('conversationError.audioFailed');
          setPendingAudio({ turnId, blob, seconds });
        }
      } else {
        setAudioError('conversationError.audioFailed');
        setPendingAudio({ turnId, blob, seconds });
      }
    } finally {
      audioController.current = null;
      setAudioBusy(false);
    }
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
    setSpeech(null);
    setSpeechError(null);
  }

  function speechLabel(turnId: string) {
    if (speech?.turnId === turnId) {
      if (speech.state === 'loading') return t('practice.speechLoading');
      if (speech.state === 'playing') return t('practice.speechStop');
    }
    return speechUrls.current.has(turnId) ? t('practice.speechReplay') : t('practice.speechPlay');
  }

  async function startPlayback(turnId: string, url: string) {
    const audio = player.current;
    if (!audio) return;
    audio.src = url;
    try {
      await audio.play();
      setSpeech({ turnId, state: 'playing' });
    } catch {
      // Trình duyệt chặn phát (ví dụ chưa có thao tác người dùng): câu trả lời văn bản vẫn còn nguyên.
      setSpeech(null);
      setSpeechError({ turnId, key: 'speechError.playbackBlocked' });
    }
  }

  async function playSpeech(turnId: string) {
    setSpeechError(null);
    if (speech?.turnId === turnId) {
      if (speech.state === 'playing') { stopPlayer(); setSpeech(null); return; }
      if (speech.state === 'loading') return;
    } else {
      stopPlayer();
      setSpeech(null);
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
      await startPlayback(turnId, url);
    } catch (error) {
      if (request.signal.aborted) return;
      setSpeech(null);
      const status = error instanceof ConversationRequestError ? error.status : 0;
      const key = SPEECH_ERRORS[status] ?? 'speechError.generic';
      setSpeechError({ turnId, key });
    } finally {
      if (speechController.current === request) speechController.current = null;
    }
  }

  function practiceStatus() {
    if (busy) return t('practice.statusBusy');
    if (audioBusy) return t('practice.statusAudioBusy');
    return conversation ? t('practice.statusReady') : t('practice.statusNoSession');
  }

  function renderTurnContent(turn: Turn) {
    if (turn.status === 'replied') {
      return (
        <div className="bubble bubble-ai">
          <p className="bubble-text">
            <span className="bubble-label">{t('practice.ai')}</span> <span lang="en">{turn.answer}</span>
          </p>
          <div className="speech-controls">
            <button type="button" className="button button-ghost button-compact" onClick={() => { void playSpeech(turn.turnId); }}
              disabled={speech?.turnId === turn.turnId && speech.state === 'loading'}>
              {speech?.turnId === turn.turnId && speech.state === 'playing' ? <StopIcon /> : <PlayIcon />}
              {speechLabel(turn.turnId)}
            </button>
            {speechError?.turnId === turn.turnId && <span className="form-alert" role="alert">{t(speechError.key)}</span>}
          </div>
        </div>
      );
    }

    if (turn.status === 'unknown') {
      return <p className="bubble bubble-ai bubble-muted">{t('practice.unknown')}</p>;
    }

    return (
      <div className="bubble bubble-ai bubble-muted">
        <p>{turn.status === 'transcribed' ? t('practice.transcribed') : t('practice.failed')}</p>
        <button type="button" className="button button-secondary button-compact" disabled={busy || !!pending || audioBusy || !!recording} onClick={() => {
          setPending({ turnId: turn.turnId, input: turn.input }); setInput(turn.input);
        }}>
          <RetryIcon />
          {t('practice.prepareRetry')}
        </button>
      </div>
    );
  }

  const failed = conversation?.turns.find((turn) => turn.status === 'failed' || turn.status === 'transcribed');
  const textDisabled = busy || !!pending || !!failed || !!recording || audioBusy || !!pendingAudio;
  return (
    <section className="practice" aria-labelledby="conversation-title">
      <div className="practice-head">
        <div>
          <p className="eyebrow">{t('practice.eyebrow')}</p>
          <h1 id="conversation-title">{t('practice.title')}</h1>
        </div>
        <div className="practice-actions">
          <button type="button" className="button button-primary button-compact" disabled={busy || !!pending || !!recording || audioBusy} onClick={() => {
            void operate(async (signal) => {
              const created = await createConversation(signal);
              if (!signal.aborted) {
                setSessions([created, ...sessions]); setConversation({ ...created, turns: [] }); setInput('');
                setPendingAudio(null); setAudioError(null);
              }
            });
          }}>
            <MicIcon />
            {t('practice.new')}
          </button>
          <button type="button" className="button button-ghost button-compact" disabled={busy || !!recording || audioBusy} onClick={() => {
            setPending(null); setInput(''); setPendingAudio(null); setAudioError(null); setAttempt((value) => value + 1);
          }}>
            {t('practice.reload')}
          </button>
        </div>
      </div>

      <p className="practice-note">{t('practice.note')}</p>

      {sessions.length > 0 && (
        <label className="session-select">
          <span>{t('practice.sessionLabel')}</span>
          <span className="select-wrap">
            <HistoryIcon className="select-icon" />
            <select aria-label={t('practice.sessionLabel')} value={conversation?.id ?? ''} disabled={busy || !!pending || !!recording || audioBusy} onChange={(event) => {
              const id = event.target.value;
              void operate(async (signal) => {
                const value = await readConversation(id, signal);
                if (!signal.aborted) { setConversation(value); setInput(''); setPendingAudio(null); setAudioError(null); }
              });
            }}>
              {sessions.map((session, index) => <option key={session.id} value={session.id}>
                {t('practice.sessionOption', { number: sessions.length - index, date: formatDate(session.createdAt) })}
              </option>)}
            </select>
          </span>
        </label>
      )}

      <p className="practice-status" role="status" aria-live="polite">
        {practiceStatus()}
      </p>

      {conversation && (
        <>
          <div className="transcript-card">
            {conversation.turns.length === 0 ? (
              <div className="transcript-empty">
                <MicIcon className="empty-icon" />
                <p>{t('practice.emptyTranscript')}</p>
              </div>
            ) : (
              <ol className="conversation-turns" aria-label={t('practice.transcriptLabel')}>
                {conversation.turns.map((turn) => <li key={turn.turnId} className="turn">
                  <p className="bubble bubble-user">
                    <span className="bubble-label">{t('practice.you')}</span> <span lang="en">{turn.input}</span>
                  </p>
                  {renderTurnContent(turn)}
                </li>)}
              </ol>
            )}
          </div>

          <div className="voice-recorder" role="group" aria-label={t('practice.recorderLabel')}>
            {!recording && !pendingAudio && (
              <>
                <button type="button" className="button button-primary record-button" disabled={busy || audioBusy || !!pending}
                  onClick={() => { void beginRecording(); }}>
                  <MicIcon />
                  {t('practice.record')}
                </button>
                <span className="meta">{t('practice.maxSeconds', { seconds: MAX_AUDIO_SECONDS })}</span>
              </>
            )}
            {recording && (
              <>
                <p role="status" className="recording-state">
                  {t('practice.recordingProgress', { seconds, max: MAX_AUDIO_SECONDS })}
                </p>
                <button type="button" className="button button-primary button-compact" onClick={() => recording.stop()}>
                  <StopIcon />
                  {t('practice.stopAndSend')}
                </button>
                <button type="button" className="button button-ghost button-compact" onClick={() => {
                  recording.cancel(); setRecording(null); setSeconds(0); setAudioError('practice.recordingCanceled');
                }}>
                  <TrashIcon />
                  {t('practice.cancelRecording')}
                </button>
              </>
            )}
            {audioBusy && <p role="status" className="recording-state">{t('practice.uploading')}</p>}
            {pendingAudio && !audioBusy && (
              <>
                <p>{t('practice.pendingAudio')}</p>
                <button type="button" className="button button-primary button-compact" onClick={() => { void uploadAudio(pendingAudio.blob, pendingAudio.turnId, pendingAudio.seconds); }}>
                  <RetryIcon />
                  {t('practice.resendAudio')}
                </button>
                <button type="button" className="button button-ghost button-compact" onClick={() => { setPendingAudio(null); setAudioError('practice.audioDiscarded'); }}>
                  {t('practice.discardAudio')}
                </button>
              </>
            )}
            {audioError && <p className="form-alert" role="alert">{t(audioError)}</p>}
          </div>

          <form className="composer" onSubmit={send}>
            <label htmlFor="conversation-input">{t('practice.messageLabel')}</label>
            <textarea id="conversation-input" required maxLength={2000} rows={2} value={input} lang="en"
              placeholder={t('practice.messagePlaceholder')}
              disabled={textDisabled} onChange={(event) => setInput(event.target.value)} />
            <button className="button button-primary button-wide" type="submit" disabled={busy || audioBusy || !!recording || !!pendingAudio || !input.trim()}>
              {pending ? t('practice.retryTurn') : t('practice.send')}
            </button>
          </form>

          <audio ref={player} hidden onEnded={() => setSpeech(null)}
            onError={() => {
              if (speech) setSpeechError({ turnId: speech.turnId, key: 'speechError.playFailed' });
              setSpeech(null);
            }} />
        </>
      )}

      {messageKey && <p className="form-alert" role="alert">{t(messageKey)}</p>}
    </section>
  );
}
