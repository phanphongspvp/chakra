import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { Conversation, ConversationSummary, SendTurn } from '@companion/shared';
import { ConversationRequestError, createConversation, listConversations, readConversation, sendConversationTurn } from './conversations';

export function ConversationPanel() {
  const [sessions, setSessions] = useState<ConversationSummary[]>([]);
  const [conversation, setConversation] = useState<Conversation | null>(null);
  const [input, setInput] = useState('');
  const [pending, setPending] = useState<SendTurn | null>(null);
  const [busy, setBusy] = useState(true);
  const [message, setMessage] = useState('');
  const [attempt, setAttempt] = useState(0);
  const controller = useRef<AbortController | null>(null);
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
    if (!conversation || !input.trim()) return;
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

  const failed = conversation?.turns.find((turn) => turn.status === 'failed');
  return (
    <section className="status-card conversation-card" aria-labelledby="conversation-title">
      <h2 id="conversation-title">Luyện hội thoại</h2>
      <p className="status-detail">Bản thử. Chỉ nhập nội dung luyện tập giả, không nhập thông tin cá nhân.</p>
      <div className="conversation-actions">
        <button type="button" disabled={busy || !!pending} onClick={() => {
          void operate(async (signal) => {
            const created = await createConversation(signal);
            if (!signal.aborted) {
              setSessions([created, ...sessions]); setConversation({ ...created, turns: [] }); setInput('');
            }
          });
        }}>Buổi mới</button>
        <button type="button" disabled={busy} onClick={() => {
          setPending(null); setInput(''); setAttempt((value) => value + 1);
        }}>Tải lại hội thoại</button>
      </div>
      {sessions.length > 0 && <label>Buổi hội thoại
        <select aria-label="Buổi hội thoại" value={conversation?.id ?? ''} disabled={busy || !!pending} onChange={(event) => {
          const id = event.target.value;
          void operate(async (signal) => {
            const value = await readConversation(id, signal);
            if (!signal.aborted) { setConversation(value); setInput(''); }
          });
        }}>
          {sessions.map((session, index) => <option key={session.id} value={session.id}>
            Buổi {sessions.length - index} · {new Date(session.createdAt).toLocaleString('vi-VN')}
          </option>)}
        </select>
      </label>}
      <p role="status" aria-live="polite">{busy ? 'Đang xử lý…' : conversation ? 'Sẵn sàng luyện tập.' : 'Chọn Buổi mới để bắt đầu.'}</p>
      {conversation && <>
        <ol className="conversation-turns" aria-label="Nội dung hội thoại">
          {conversation.turns.map((turn) => <li key={turn.turnId}>
            <p><strong>Bạn:</strong> {turn.input}</p>
            {turn.status === 'replied' ? <p><strong>AI:</strong> {turn.answer}</p> : turn.status === 'unknown' ? <p>Chưa rõ kết quả lượt này; hãy gửi như tin nhắn mới.</p> : <>
              <p>Lượt này chưa có câu trả lời.</p>
              <button type="button" disabled={busy || !!pending} onClick={() => {
                setPending({ turnId: turn.turnId, input: turn.input }); setInput(turn.input);
              }}>Chuẩn bị thử lại</button>
            </>}
          </li>)}
        </ol>
        <form onSubmit={send}>
          <label htmlFor="conversation-input">Tin nhắn tiếng Anh</label>
          <textarea id="conversation-input" required maxLength={2000} rows={3} value={input}
            disabled={busy || !!pending || !!failed} onChange={(event) => setInput(event.target.value)} />
          <button type="submit" disabled={busy || !input.trim()}>{pending ? 'Thử lại cùng lượt' : 'Gửi tin nhắn'}</button>
        </form>
      </>}
      {message && <p role="alert">{message}</p>}
    </section>
  );
}
