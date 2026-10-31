import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { Conversation, ConversationSummary, SendTurn, Turn } from '@companion/shared';
import {
  ConversationRequestError, createConversation, listConversations, readConversation, sendConversationAudio, sendConversationTurn,
  speakConversationTurn,
} from '../lib/conversations';
import { MAX_AUDIO_SECONDS, RecordingError, startAudioRecording, type Recording, type RecordingErrorCode } from '../lib/audio-recorder';
import { formatSessionDate } from '../lib/format';
import { HistoryIcon, MicIcon, PlayIcon, RetryIcon, StopIcon, TrashIcon } from '../components/icons';

const RECORDING_MESSAGES: Record<RecordingErrorCode, string> = {
  denied: 'Bạn đã từ chối quyền micro. Hãy cho phép micro trong cài đặt trình duyệt rồi thử lại.',
  missing: 'Không tìm thấy micro trên thiết bị này.',
  unsupported: 'Trình duyệt hoặc thiết bị này không hỗ trợ ghi âm.',
  failed: 'Không bắt đầu được ghi âm. Hãy thử lại.',
};

const SPEECH_ERRORS: Record<number, string> = {
  401: 'Phiên đã hết hạn. Vui lòng đăng nhập lại.',
  409: 'Đang tạo giọng nói cho lượt này. Hãy chờ một chút rồi bấm Phát lại.',
  410: 'Âm thanh đã được dọn. Hãy bấm Phát để tạo lại.',
  429: 'Đã hết hạn mức tạo giọng nói. Bạn vẫn đọc được câu trả lời bằng văn bản.',
  502: 'Chưa tạo được giọng nói cho lượt này. Câu trả lời văn bản vẫn có sẵn.',
};

type ConversationPanelProps = {
  /** Mở đúng buổi được chọn từ Lịch sử; để trống thì mở buổi gần nhất. */
  initialConversationId?: string | null;
};

export function ConversationPanel({ initialConversationId = null }: ConversationPanelProps) {
  const [sessions, setSessions] = useState<ConversationSummary[]>([]);
  const [conversation, setConversation] = useState<Conversation | null>(null);
  const [input, setInput] = useState('');
  const [pending, setPending] = useState<SendTurn | null>(null);
  const [busy, setBusy] = useState(true);
  const [message, setMessage] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [recording, setRecording] = useState<Recording | null>(null);
  const [seconds, setSeconds] = useState(0);
  const [audioBusy, setAudioBusy] = useState(false);
  const [audioError, setAudioError] = useState('');
  const [pendingAudio, setPendingAudio] = useState<{ turnId: string; blob: Blob; seconds: number } | null>(null);
  const controller = useRef<AbortController | null>(null);
  // Chỉ dùng ID mở từ Lịch sử cho lần tải đầu; các lần "Tải lại" sau đó mở buổi gần nhất.
  const startupId = useRef(initialConversationId);
  const audioController = useRef<AbortController | null>(null);
  const recordingRef = useRef<Recording | null>(null);
  const secondsRef = useRef(0);
  const inFlight = useRef(false);
  const [speech, setSpeech] = useState<{ turnId: string; state: 'loading' | 'playing' } | null>(null);
  const [speechError, setSpeechError] = useState<{ turnId: string; message: string } | null>(null);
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
      if (!active.signal.aborted) { setSessions(items); setConversation(latest); setMessage(''); }
    }).catch((error: unknown) => {
      if (!active.signal.aborted) {
        if (error instanceof ConversationRequestError && error.status === 401) {
          setConversation(null); setSessions([]); setPending(null); setInput('');
          setMessage('Phiên đã hết hạn. Vui lòng đăng nhập lại.');
        } else {
          setMessage('Không tải được hội thoại. Hãy thử tải lại.');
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
    setMessage('');
    try { await action(signal); }
    catch (error) {
      if (!signal.aborted) {
        if (error instanceof ConversationRequestError && error.status === 401) {
          setConversation(null); setSessions([]); setPending(null); setInput('');
          setMessage('Phiên đã hết hạn. Vui lòng đăng nhập lại.');
        } else if (error instanceof ConversationRequestError && error.status === 429) {
          setMessage('Đã hết hạn mức sử dụng AI. Hãy thử lại sau.');
        } else {
          setMessage('Không thể xử lý. Hãy thử lại với cùng lượt hoặc tải lại hội thoại.');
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
        setMessage('Chưa rõ AI đã xử lý lượt này chưa. Để tránh tính phí hai lần, hãy gửi lại như một tin nhắn mới.');
      }
      else setMessage('AI chưa trả lời được. Bạn có thể thử lại cùng lượt.');
    });
  }

  async function beginRecording() {
    if (!conversation || recording || pendingAudio) return;
    setAudioError('');
    setMessage('');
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
        setAudioError(error instanceof RecordingError ? RECORDING_MESSAGES[error.code] : RECORDING_MESSAGES.failed);
      });
    } catch (error) {
      setAudioError(error instanceof RecordingError ? RECORDING_MESSAGES[error.code] : RECORDING_MESSAGES.failed);
    }
  }

  async function uploadAudio(blob: Blob, turnId: string, seconds: number) {
    if (!conversation) return;
    const sessionId = conversation.id;
    const upload = new AbortController();
    audioController.current = upload;
    setAudioBusy(true);
    setAudioError('');
    setMessage('');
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
      if (result.status === 'replied') setMessage('');
      else if (result.status === 'unknown') setMessage('Chưa rõ AI đã xử lý lượt này chưa. Để tránh tính phí hai lần, hãy ghi một lượt mới.');
      else if (result.status === 'transcribed') setMessage('Đã chép lời nhưng AI chưa trả lời. Hãy dùng nút thử lại bên dưới.');
      else setMessage('AI chưa trả lời được. Bạn có thể dùng nút thử lại bên dưới.');
    } catch (error) {
      if (upload.signal.aborted) return;
      if (error instanceof ConversationRequestError) {
        if (error.status === 401) {
          setConversation(null); setSessions([]); setPending(null); setInput(''); setPendingAudio(null);
          setMessage('Phiên đã hết hạn. Vui lòng đăng nhập lại.');
        } else if (error.status === 413) {
          setAudioError('Bản ghi quá lớn. Hãy ghi đoạn ngắn hơn.');
          setPendingAudio(null);
        } else if (error.status === 415 || error.status === 400) {
          setAudioError('Bản ghi không hợp lệ hoặc sai định dạng. Hãy ghi lại.');
          setPendingAudio(null);
        } else if (error.status === 422) {
          setAudioError('Không nhận dạng được giọng nói. Hãy ghi lại rõ hơn.');
          setPendingAudio(null);
        } else if (error.status === 409) {
          setAudioError('Lượt ghi âm này đã được xử lý trước đó. Hãy tải lại hội thoại.');
          setPendingAudio(null);
        } else if (error.status === 429) {
          setAudioError('Đã hết hạn mức nhận dạng giọng nói hoặc AI. Hãy thử lại sau.');
          setPendingAudio({ turnId, blob, seconds });
        } else if (error.status === 503) {
          // 503 xảy ra trước khi có bản chép lời (file tạm, cơ sở dữ liệu, hủy khi chờ); gửi lại cùng lượt không tính phí trùng.
          setAudioError('Hệ thống đang bận. Hãy gửi lại bản ghi.');
          setPendingAudio({ turnId, blob, seconds });
        } else if (error.status === 502) {
          setAudioError('Chưa rõ nhà cung cấp đã xử lý bản ghi chưa. Hãy ghi một lượt mới để tránh tính phí hai lần.');
          setPendingAudio(null);
        } else {
          setAudioError('Không gửi được bản ghi. Hãy thử gửi lại.');
          setPendingAudio({ turnId, blob, seconds });
        }
      } else {
        setAudioError('Không gửi được bản ghi. Hãy thử gửi lại.');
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
      if (speech.state === 'loading') return 'Đang tạo giọng nói…';
      if (speech.state === 'playing') return 'Dừng';
    }
    return speechUrls.current.has(turnId) ? 'Phát lại' : 'Phát';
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
      setSpeechError({ turnId, message: 'Trình duyệt chặn phát âm thanh. Hãy bấm Phát để nghe.' });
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
      const message = SPEECH_ERRORS[status] ?? 'Không tải được âm thanh. Câu trả lời văn bản vẫn có sẵn.';
      setSpeechError({ turnId, message });
    } finally {
      if (speechController.current === request) speechController.current = null;
    }
  }

  function practiceStatus() {
    if (busy) return 'Đang xử lý…';
    if (audioBusy) return 'Đang chuyển giọng nói thành chữ…';
    return conversation ? 'Sẵn sàng luyện tập.' : 'Chọn Buổi mới để bắt đầu.';
  }

  function renderTurnContent(turn: Turn) {
    if (turn.status === 'replied') {
      return (
        <div className="bubble bubble-ai">
          <p className="bubble-text">
            <span className="bubble-label">AI:</span> <span lang="en">{turn.answer}</span>
          </p>
          <div className="speech-controls">
            <button type="button" className="button button-ghost button-compact" onClick={() => { void playSpeech(turn.turnId); }}
              disabled={speech?.turnId === turn.turnId && speech.state === 'loading'}>
              {speech?.turnId === turn.turnId && speech.state === 'playing' ? <StopIcon /> : <PlayIcon />}
              {speechLabel(turn.turnId)}
            </button>
            {speechError?.turnId === turn.turnId && <span className="form-alert" role="alert">{speechError.message}</span>}
          </div>
        </div>
      );
    }

    if (turn.status === 'unknown') {
      return <p className="bubble bubble-ai bubble-muted">Chưa rõ kết quả lượt này; hãy gửi như tin nhắn mới.</p>;
    }

    return (
      <div className="bubble bubble-ai bubble-muted">
        <p>{turn.status === 'transcribed' ? 'Đã chép lời, chưa có câu trả lời.' : 'Lượt này chưa có câu trả lời.'}</p>
        <button type="button" className="button button-secondary button-compact" disabled={busy || !!pending || audioBusy || !!recording} onClick={() => {
          setPending({ turnId: turn.turnId, input: turn.input }); setInput(turn.input);
        }}>
          <RetryIcon />
          Chuẩn bị thử lại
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
          <p className="eyebrow">Luyện tập</p>
          <h1 id="conversation-title">Luyện hội thoại</h1>
        </div>
        <div className="practice-actions">
          <button type="button" className="button button-primary button-compact" disabled={busy || !!pending || !!recording || audioBusy} onClick={() => {
            void operate(async (signal) => {
              const created = await createConversation(signal);
              if (!signal.aborted) {
                setSessions([created, ...sessions]); setConversation({ ...created, turns: [] }); setInput('');
                setPendingAudio(null); setAudioError('');
              }
            });
          }}>
            <MicIcon />
            Buổi mới
          </button>
          <button type="button" className="button button-ghost button-compact" disabled={busy || !!recording || audioBusy} onClick={() => {
            setPending(null); setInput(''); setPendingAudio(null); setAudioError(''); setAttempt((value) => value + 1);
          }}>
            Tải lại hội thoại
          </button>
        </div>
      </div>

      <p className="practice-note">Bản thử. Chỉ nhập nội dung luyện tập giả, không nhập thông tin cá nhân.</p>

      {sessions.length > 0 && (
        <label className="session-select">
          <span>Buổi hội thoại</span>
          <span className="select-wrap">
            <HistoryIcon className="select-icon" />
            <select aria-label="Buổi hội thoại" value={conversation?.id ?? ''} disabled={busy || !!pending || !!recording || audioBusy} onChange={(event) => {
              const id = event.target.value;
              void operate(async (signal) => {
                const value = await readConversation(id, signal);
                if (!signal.aborted) { setConversation(value); setInput(''); setPendingAudio(null); setAudioError(''); }
              });
            }}>
              {sessions.map((session, index) => <option key={session.id} value={session.id}>
                Buổi {sessions.length - index} · {formatSessionDate(session.createdAt)}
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
                <p>Buổi luyện đã sẵn sàng. Hãy ghi âm hoặc nhập câu trả lời đầu tiên.</p>
              </div>
            ) : (
              <ol className="conversation-turns" aria-label="Nội dung hội thoại">
                {conversation.turns.map((turn) => <li key={turn.turnId} className="turn">
                  <p className="bubble bubble-user">
                    <span className="bubble-label">Bạn:</span> <span lang="en">{turn.input}</span>
                  </p>
                  {renderTurnContent(turn)}
                </li>)}
              </ol>
            )}
          </div>

          <div className="voice-recorder" role="group" aria-label="Ghi âm câu trả lời">
            {!recording && !pendingAudio && (
              <>
                <button type="button" className="button button-primary record-button" disabled={busy || audioBusy || !!pending}
                  onClick={() => { void beginRecording(); }}>
                  <MicIcon />
                  Ghi âm
                </button>
                <span className="meta">Tối đa {MAX_AUDIO_SECONDS} giây mỗi lượt.</span>
              </>
            )}
            {recording && (
              <>
                <p role="status" className="recording-state">Đang ghi âm… {seconds} giây / {MAX_AUDIO_SECONDS} giây</p>
                <button type="button" className="button button-primary button-compact" onClick={() => recording.stop()}>
                  <StopIcon />
                  Dừng và gửi
                </button>
                <button type="button" className="button button-ghost button-compact" onClick={() => {
                  recording.cancel(); setRecording(null); setSeconds(0); setAudioError('Đã hủy bản ghi.');
                }}>
                  <TrashIcon />
                  Hủy bản ghi
                </button>
              </>
            )}
            {audioBusy && <p role="status" className="recording-state">Đang gửi bản ghi…</p>}
            {pendingAudio && !audioBusy && (
              <>
                <p>Bản ghi chưa được xác nhận.</p>
                <button type="button" className="button button-primary button-compact" onClick={() => { void uploadAudio(pendingAudio.blob, pendingAudio.turnId, pendingAudio.seconds); }}>
                  <RetryIcon />
                  Gửi lại bản ghi
                </button>
                <button type="button" className="button button-ghost button-compact" onClick={() => { setPendingAudio(null); setAudioError('Đã bỏ bản ghi chưa gửi.'); }}>
                  Bỏ bản ghi
                </button>
              </>
            )}
            {audioError && <p className="form-alert" role="alert">{audioError}</p>}
          </div>

          <form className="composer" onSubmit={send}>
            <label htmlFor="conversation-input">Tin nhắn tiếng Anh</label>
            <textarea id="conversation-input" required maxLength={2000} rows={2} value={input}
              placeholder="Nhập câu trả lời bằng tiếng Anh…"
              disabled={textDisabled} onChange={(event) => setInput(event.target.value)} />
            <button className="button button-primary button-wide" type="submit" disabled={busy || audioBusy || !!recording || !!pendingAudio || !input.trim()}>
              {pending ? 'Thử lại cùng lượt' : 'Gửi tin nhắn'}
            </button>
          </form>

          <audio ref={player} hidden onEnded={() => setSpeech(null)}
            onError={() => {
              if (speech) setSpeechError({ turnId: speech.turnId, message: 'Không phát được âm thanh. Câu trả lời văn bản vẫn có sẵn.' });
              setSpeech(null);
            }} />
        </>
      )}

      {message && <p className="form-alert" role="alert">{message}</p>}
    </section>
  );
}
