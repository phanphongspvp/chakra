import { useState, type FormEvent } from 'react';
import { Brand, BrandMark } from '../components/Brand';
import { LanguageToggle } from '../components/LanguageToggle';
import { EyeIcon, EyeOffIcon } from '../components/icons';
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
        <Brand title={t('login.headerTitle')} />
        <LanguageToggle />
      </header>

      <main className="auth-main">
        <div className="auth-content">
          <div className="auth-brand">
            <BrandMark size={48} />
            <span className="auth-brand-name">Chakra</span>
          </div>
          <h1 id="login-title">{t('login.title')}</h1>
          <p className="auth-subtitle">{t('login.subtitle')}</p>

          {(message || logoutFailed) && (
            <div className="auth-error" role="alert">
              <p className="auth-error-title">{t(logoutFailed ? 'login.logoutErrorTitle' : 'login.errorTitle')}</p>
              {message && <p>{message}</p>}
              {logoutFailed && (
                <button type="button" className="button button-secondary button-compact" disabled={busy}
                  onClick={() => { void onRetryLogout(); }}>
                  {t('login.retryLogout')}
                </button>
              )}
            </div>
          )}

          <form className="auth-form" aria-labelledby="login-title" onSubmit={(event) => { void submit(event); }}>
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
                {showPassword ? <EyeOffIcon /> : <EyeIcon />}
              </button>
            </div>
            <button className="button button-primary button-wide" type="submit" disabled={busy}>
              {busy ? t('login.submitting') : t('login.submit')}
            </button>
          </form>

          <p className="auth-note">{t('login.note')}</p>
        </div>
      </main>
    </div>
  );
}
