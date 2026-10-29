import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { Conversation, ConversationSummary, SendTurn } from '@companion/shared';
import {
  ConversationRequestError, createConversation, listConversations, readConversation, sendConversationAudio, sendConversationTurn,
} from './conversations';
import { MAX_AUDIO_SECONDS, RecordingError, startAudioRecording, type Recording, type RecordingErrorCode } from './audio-recorder';

const RECORDING_MESSAGES: Record<RecordingErrorCode, string> = {
  denied: 'Bạn đã từ chối quyền micro. Hãy cho phép micro trong cài đặt trình duyệt rồi thử lại.',
  missing: 'Không tìm thấy micro trên thiết bị này.',
  unsupported: 'Trình duyệt hoặc thiết bị này không hỗ trợ ghi âm.',
  failed: 'Không bắt đầu được ghi âm. Hãy thử lại.',
};

export function ConversationPanel() {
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
  const audioController = useRef<AbortController | null>(null);
  const recordingRef = useRef<Recording | null>(null);
  const secondsRef = useRef(0);
  const inFlight = useRef(false);

  useEffect(() => {
    const active = new AbortController();
    controller.current = active;
    inFlight.current = true;
    setBusy(true);
    void listConversations(active.signal).then(async (items) => {
      const latest = items[0] ? await readConversation(items[0].id, active.signal) : null;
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
      if (!active.signal.aborted) { setBusy(false); inFlight.current = false; }
    });
    return () => active.abort();
  }, [attempt]);

  useEffect(() => { recordingRef.current = recording; }, [recording]);
  useEffect(() => () => {
    // Rời trang khi đang ghi hoặc đang gửi: dừng micro/kết nối, dữ liệu không được gửi tiếp.
    recordingRef.current?.cancel();
    audioController.current?.abort();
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

  const failed = conversation?.turns.find((turn) => turn.status === 'failed' || turn.status === 'transcribed');
  const textDisabled = busy || !!pending || !!failed || !!recording || audioBusy || !!pendingAudio;
  return (
    <section className="status-card conversation-card" aria-labelledby="conversation-title">
      <h2 id="conversation-title">Luyện hội thoại</h2>
      <p className="status-detail">Bản thử. Chỉ nhập nội dung luyện tập giả, không nhập thông tin cá nhân.</p>
      <div className="conversation-actions">
        <button type="button" disabled={busy || !!pending || !!recording || audioBusy} onClick={() => {
          void operate(async (signal) => {
            const created = await createConversation(signal);
            if (!signal.aborted) {
              setSessions([created, ...sessions]); setConversation({ ...created, turns: [] }); setInput('');
              setPendingAudio(null); setAudioError('');
            }
          });
        }}>Buổi mới</button>
        <button type="button" disabled={busy || !!recording || audioBusy} onClick={() => {
          setPending(null); setInput(''); setPendingAudio(null); setAudioError(''); setAttempt((value) => value + 1);
        }}>Tải lại hội thoại</button>
      </div>
      {sessions.length > 0 && <label>Buổi hội thoại
        <select aria-label="Buổi hội thoại" value={conversation?.id ?? ''} disabled={busy || !!pending || !!recording || audioBusy} onChange={(event) => {
          const id = event.target.value;
          void operate(async (signal) => {
            const value = await readConversation(id, signal);
            if (!signal.aborted) { setConversation(value); setInput(''); setPendingAudio(null); setAudioError(''); }
          });
        }}>
          {sessions.map((session, index) => <option key={session.id} value={session.id}>
            Buổi {sessions.length - index} · {new Date(session.createdAt).toLocaleString('vi-VN')}
          </option>)}
        </select>
      </label>}
      <p role="status" aria-live="polite">{busy ? 'Đang xử lý…' : audioBusy ? 'Đang chuyển giọng nói thành chữ…' : conversation ? 'Sẵn sàng luyện tập.' : 'Chọn Buổi mới để bắt đầu.'}</p>
      {conversation && <>
        <div className="voice-recorder">
          {!recording && !pendingAudio && <>
            <button type="button" disabled={busy || audioBusy || !!pending}
              onClick={() => { void beginRecording(); }}>Ghi âm</button>
            <span className="status-detail">Tối đa {MAX_AUDIO_SECONDS} giây mỗi lượt.</span>
          </>}
          {recording && <>
            <p role="status" className="recording-state">Đang ghi âm… {seconds} giây / {MAX_AUDIO_SECONDS} giây</p>
            <button type="button" onClick={() => recording.stop()}>Dừng và gửi</button>
            <button type="button" onClick={() => {
              recording.cancel(); setRecording(null); setSeconds(0); setAudioError('Đã hủy bản ghi.');
            }}>Hủy bản ghi</button>
          </>}
          {audioBusy && <p role="status">Đang gửi bản ghi…</p>}
          {pendingAudio && !audioBusy && <>
            <p>Bản ghi chưa được xác nhận.</p>
            <button type="button" onClick={() => { void uploadAudio(pendingAudio.blob, pendingAudio.turnId, pendingAudio.seconds); }}>Gửi lại bản ghi</button>
            <button type="button" onClick={() => { setPendingAudio(null); setAudioError('Đã bỏ bản ghi chưa gửi.'); }}>Bỏ bản ghi</button>
          </>}
          {audioError && <p role="alert">{audioError}</p>}
        </div>
        <ol className="conversation-turns" aria-label="Nội dung hội thoại">
          {conversation.turns.map((turn) => <li key={turn.turnId}>
            <p><strong>Bạn:</strong> {turn.input}</p>
            {turn.status === 'replied' ? <p><strong>AI:</strong> {turn.answer}</p> : turn.status === 'unknown' ? <p>Chưa rõ kết quả lượt này; hãy gửi như tin nhắn mới.</p> : <>
              <p>{turn.status === 'transcribed' ? 'Đã chép lời, chưa có câu trả lời.' : 'Lượt này chưa có câu trả lời.'}</p>
              <button type="button" disabled={busy || !!pending || audioBusy || !!recording} onClick={() => {
                setPending({ turnId: turn.turnId, input: turn.input }); setInput(turn.input);
              }}>Chuẩn bị thử lại</button>
            </>}
          </li>)}
        </ol>
        <form onSubmit={send}>
          <label htmlFor="conversation-input">Tin nhắn tiếng Anh</label>
          <textarea id="conversation-input" required maxLength={2000} rows={3} value={input}
            disabled={textDisabled} onChange={(event) => setInput(event.target.value)} />
          <button type="submit" disabled={busy || audioBusy || !!recording || !!pendingAudio || !input.trim()}>{pending ? 'Thử lại cùng lượt' : 'Gửi tin nhắn'}</button>
        </form>
      </>}
      {message && <p role="alert">{message}</p>}
    </section>
  );
}
