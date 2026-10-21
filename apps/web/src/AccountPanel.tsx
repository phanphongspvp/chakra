import { useEffect, useRef, useState, type FormEvent } from 'react';
import { sessionResponseSchema, type SessionResponse } from '@companion/shared';
import { AuthError, authRequest, currentSession } from './auth';
import { ConversationPanel } from './ConversationPanel';

export function AccountPanel() {
  const [session, setSession] = useState<SessionResponse | null>(null);
  const [checking, setChecking] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [logoutFailed, setLogoutFailed] = useState(false);
  const generation = useRef(0);
  const authPending = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    const refresh = () => {
      if (authPending.current) return;
      const current = ++generation.current;
      setSession(null);
      setChecking(true);
      void currentSession(controller.signal).then((value) => {
        if (!controller.signal.aborted && generation.current === current) {
          setSession(value);
          setMessage('');
        }
      }).catch((error: unknown) => {
        if (!controller.signal.aborted && generation.current === current) {
          setSession(null);
          setMessage(error instanceof AuthError && error.status === 401 ? '' : 'Không thể kết nối. Vui lòng thử lại.');
        }
      }).finally(() => {
        if (!controller.signal.aborted && generation.current === current) setChecking(false);
      });
    };
    const onVisible = () => { if (document.visibilityState === 'visible') refresh(); };
    refresh();
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      controller.abort();
      generation.current++;
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);

  useEffect(() => {
    if (!session) return;
    const timer = window.setTimeout(() => {
      generation.current++;
      setSession(null);
      setMessage('Phiên đã hết hạn. Vui lòng đăng nhập lại.');
    }, Math.max(0, Date.parse(session.expiresAt) - Date.now()));
    return () => window.clearTimeout(timer);
  }, [session]);

  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    authPending.current = true;
    const current = ++generation.current;
    setBusy(true);
    setLogoutFailed(false);
    setMessage('');
    const body = JSON.stringify({ username, password });
    setPassword('');
    try {
      const response = await authRequest('login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body });
      const value = sessionResponseSchema.parse(await response.json());
      if (generation.current === current) setSession(value);
    } catch (error) {
      if (generation.current === current) setMessage(error instanceof AuthError && error.status === 429
        ? 'Bạn đã thử quá nhiều lần. Vui lòng chờ một phút.'
        : 'Không thể đăng nhập. Kiểm tra tài khoản và mật khẩu, rồi thử lại.');
    } finally {
      authPending.current = false;
      setBusy(false);
    }
  }

  async function logout() {
    authPending.current = true;
    generation.current++;
    setSession(null);
    setUsername('');
    setBusy(true);
    setMessage('');
    try {
      await authRequest('logout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      setLogoutFailed(false);
    } catch (error) {
      if (!(error instanceof AuthError && error.status === 401)) {
        setLogoutFailed(true);
        setMessage('Chưa xác nhận đăng xuất trên máy chủ. Vui lòng kết nối lại và thử đăng xuất lần nữa.');
      }
    } finally {
      authPending.current = false;
      setBusy(false);
    }
  }

  return (
    <section className="status-card account-card" aria-labelledby="account-title">
      <h2 id="account-title">Tài khoản riêng tư</h2>
      {checking ? <p aria-live="polite">Đang kiểm tra phiên…</p> : session ? (
        <>
          <p>Xin chào, <strong>{session.user.username}</strong>.</p>
          <p className="status-detail">Đây là thông tin tài khoản của bạn.</p>
          <button type="button" disabled={busy} onClick={() => { void logout(); }}>Đăng xuất</button>
          <ConversationPanel key={session.user.id} />
        </>
      ) : (
        <form onSubmit={(event) => { void login(event); }}>
          <p className="status-detail">Dùng tài khoản được chủ hệ thống cấp để truy cập.</p>
          <label htmlFor="username">Tên tài khoản</label>
          <input id="username" name="username" autoComplete="username" required minLength={3} maxLength={32}
            value={username} onChange={(event) => setUsername(event.target.value)} disabled={busy} />
          <label htmlFor="password">Mật khẩu</label>
          <input id="password" name="password" type="password" autoComplete="current-password" required minLength={15} maxLength={128}
            value={password} onChange={(event) => setPassword(event.target.value)} disabled={busy} />
          <button type="submit" disabled={busy}>{busy ? 'Đang xử lý…' : 'Đăng nhập'}</button>
        </form>
      )}
      {message && <p role="alert">{message}</p>}
      {logoutFailed && <button type="button" disabled={busy} onClick={() => { void logout(); }}>Thử đăng xuất lại</button>}
    </section>
  );
}
