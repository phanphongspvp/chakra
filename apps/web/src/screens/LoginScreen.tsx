import { useState, type FormEvent } from 'react';
import { MicIcon } from '../components/icons';

type LoginScreenProps = {
  busy: boolean;
  message: string;
  logoutFailed: boolean;
  onLogin: (username: string, password: string) => Promise<void>;
  onRetryLogout: () => Promise<void>;
};

export function LoginScreen({ busy, message, logoutFailed, onLogin, onRetryLogout }: LoginScreenProps) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const submitted = password;
    setPassword('');
    await onLogin(username, submitted);
  }

  return (
    <div className="auth-shell">
      <header className="auth-header">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">a</span>
          <span className="brand-copy">
            <span className="brand-kicker">Speaking Companion</span>
            <span className="brand-title">Luyện nói tiếng Anh</span>
          </span>
        </div>
      </header>

      <main className="auth-main">
        <section className="auth-card" aria-labelledby="login-title">
          <span className="pill"><MicIcon className="pill-icon" /> Luyện nói mỗi ngày</span>
          <h1 id="login-title">Chào mừng trở lại.</h1>
          <p className="auth-subtitle">Đăng nhập vào tài khoản học tập</p>
          <p className="lede">
            Tiếp tục luyện nói tiếng Anh với phản hồi theo nhịp của riêng bạn.
          </p>

          <form className="auth-form" onSubmit={(event) => { void submit(event); }}>
            <label htmlFor="username">Tên tài khoản</label>
            <input id="username" name="username" autoComplete="username" required minLength={3} maxLength={32}
              value={username} onChange={(event) => setUsername(event.target.value)} disabled={busy} />
            <label htmlFor="password">Mật khẩu</label>
            <input id="password" name="password" type="password" autoComplete="current-password" required minLength={15} maxLength={128}
              value={password} onChange={(event) => setPassword(event.target.value)} disabled={busy} />
            <button className="button button-primary button-wide" type="submit" disabled={busy}>
              {busy ? 'Đang xử lý…' : 'Đăng nhập'}
            </button>
          </form>

          {message && <p className="form-alert" role="alert">{message}</p>}
          {logoutFailed && (
            <button type="button" className="button button-secondary button-wide" disabled={busy}
              onClick={() => { void onRetryLogout(); }}>
              Thử đăng xuất lại
            </button>
          )}

          <p className="meta">
            Dùng tài khoản được chủ hệ thống cấp để truy cập. Không có đăng ký công khai.
          </p>
        </section>
      </main>

      <footer className="auth-footer">Không có khôi phục mật khẩu tự động.</footer>
    </div>
  );
}
