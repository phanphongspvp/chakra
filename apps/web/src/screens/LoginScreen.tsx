import { useState, type FormEvent } from 'react';
import { Brand } from '../components/Brand';
import { LanguageToggle } from '../components/LanguageToggle';
import { MicIcon } from '../components/icons';
import { useI18n } from '../i18n/useI18n';

type LoginScreenProps = {
  busy: boolean;
  message: string;
  logoutFailed: boolean;
  onLogin: (username: string, password: string) => Promise<void>;
  onRetryLogout: () => Promise<void>;
};

export function LoginScreen({ busy, message, logoutFailed, onLogin, onRetryLogout }: LoginScreenProps) {
  const { t } = useI18n();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const submitted = password;
    setPassword('');
    await onLogin(username, submitted);
  }

  return (
    <div className="auth-shell">
      <header className="auth-header">
        <Brand title={t('login.brandTitle')} />
        <LanguageToggle />
      </header>

      <main className="auth-main">
        <section className="auth-card" aria-labelledby="login-title">
          <span className="pill"><MicIcon className="pill-icon" /> {t('login.pill')}</span>
          <h1 id="login-title">{t('login.title')}</h1>
          <p className="auth-subtitle">{t('login.subtitle')}</p>
          <p className="lede">{t('login.lede')}</p>

          <form className="auth-form" onSubmit={(event) => { void submit(event); }}>
            <label htmlFor="username">{t('login.username')}</label>
            <input id="username" name="username" autoComplete="username" required minLength={3} maxLength={32}
              value={username} onChange={(event) => setUsername(event.target.value)} disabled={busy} />
            <label htmlFor="password">{t('login.password')}</label>
            <div className="password-field">
              <input id="password" name="password" type={showPassword ? 'text' : 'password'} autoComplete="current-password"
                required minLength={15} maxLength={128}
                value={password} onChange={(event) => setPassword(event.target.value)} disabled={busy} />
              <button type="button" className="password-toggle" aria-pressed={showPassword}
                aria-label={t(showPassword ? 'login.hidePassword' : 'login.showPassword')}
                disabled={busy} onClick={() => setShowPassword((value) => !value)}>
                {t(showPassword ? 'login.hide' : 'login.show')}
              </button>
            </div>
            <button className="button button-primary button-wide" type="submit" disabled={busy}>
              {busy ? t('login.submitting') : t('login.submit')}
            </button>
          </form>

          {message && <p className="form-alert" role="alert">{message}</p>}
          {logoutFailed && (
            <button type="button" className="button button-secondary button-wide" disabled={busy}
              onClick={() => { void onRetryLogout(); }}>
              {t('login.retryLogout')}
            </button>
          )}

          <p className="meta">{t('login.note')}</p>

          <div className="auth-support">
            <p className="auth-support-title">{t('login.supportTitle')}</p>
            <p className="meta">{t('login.supportBody')}</p>
          </div>
        </section>
      </main>

      <footer className="auth-footer">{t('login.footer')}</footer>
    </div>
  );
}
