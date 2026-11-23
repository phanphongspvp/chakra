import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Brand, BrandMark } from '../components/Brand';
import { LanguageToggle } from '../components/LanguageToggle';
import { EyeIcon, EyeOffIcon } from '../components/icons';
import { useI18n } from '../i18n/useI18n';
import type { TranslationKey } from '../i18n/dictionary';
import type { RegistrationOutcome, VerificationOutcome, VerificationResult } from '../hooks/useSession';

type Step = 'login' | 'register' | 'verify' | 'password';

type LoginScreenProps = {
  busy: boolean;
  message: string;
  logoutFailed: boolean;
  onLogin: (identifier: string, password: string) => Promise<void>;
  onRegister: (email: string) => Promise<RegistrationOutcome>;
  onResend: (email: string) => Promise<RegistrationOutcome>;
  onVerify: (email: string, code: string) => Promise<VerificationResult>;
  onComplete: (email: string, token: string, password: string) => Promise<VerificationOutcome>;
  onRetryLogout: () => Promise<void>;
};

const gmailPattern = /^[^@\s]+@gmail\.com$/;
const resendSeconds = 60;
const passwordMinLength = 15;

function useOutcomeMessage() {
  const { t } = useI18n();
  return (outcome: RegistrationOutcome | VerificationOutcome, invalidKey: TranslationKey) => {
    if (outcome === 'invalid') return t(invalidKey);
    if (outcome === 'throttled') return t('auth.tooManyAttempts');
    if (outcome === 'offline') return t('auth.offline');
    return t('auth.connectError');
  };
}

/** Ô mật khẩu có nút hiện/ẩn dùng chung cho đăng nhập và bước tạo mật khẩu. */
function PasswordField({ id, label, autoComplete, value, busy, onChange }: {
  id: string; label: string; autoComplete: string; value: string; busy: boolean;
  onChange: (value: string) => void;
}) {
  const { t } = useI18n();
  const [visible, setVisible] = useState(false);
  return (
    <>
      <label htmlFor={id}>{label}</label>
      <div className="password-field">
        <input id={id} name={id} type={visible ? 'text' : 'password'} autoComplete={autoComplete}
          required minLength={passwordMinLength} maxLength={128}
          value={value} onChange={(event) => onChange(event.target.value)} disabled={busy} />
        <button type="button" className="password-toggle" aria-pressed={visible}
          aria-label={t(visible ? 'login.hidePassword' : 'login.showPassword')}
          disabled={busy} onClick={() => setVisible((current) => !current)}>
          {visible ? <EyeOffIcon /> : <EyeIcon />}
        </button>
      </div>
    </>
  );
}

function LoginStep({ busy, message, logoutFailed, onLogin, onRetryLogout, onCreate }: {
  busy: boolean; message: string; logoutFailed: boolean;
  onLogin: LoginScreenProps['onLogin']; onRetryLogout: () => Promise<void>; onCreate: () => void;
}) {
  const { t } = useI18n();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const submitted = password;
    setPassword('');
    await onLogin(identifier, submitted);
  }

  return (
    <>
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
        <label htmlFor="identifier">{t('login.identifier')}</label>
        <input id="identifier" name="identifier" autoComplete="username" required maxLength={254}
          value={identifier} onChange={(event) => setIdentifier(event.target.value)} disabled={busy} />
        <PasswordField id="password" label={t('login.password')} autoComplete="current-password"
          value={password} busy={busy} onChange={setPassword} />
        <button className="button button-primary button-wide" type="submit" disabled={busy}>
          {busy ? t('login.submitting') : t('login.submit')}
        </button>
        <button className="button button-secondary button-wide auth-switch" type="button"
          disabled={busy} onClick={onCreate}>
          {t('login.createAccount')}
        </button>
      </form>

      <p className="auth-note">{t('login.note')}</p>
    </>
  );
}

/** Bước 1: chỉ email. Email đã có tài khoản trả lỗi yêu cầu dùng email khác. */
function EmailStep({ busy, initialEmail, onRegister, onSent, onBack }: {
  busy: boolean; initialEmail: string;
  onRegister: LoginScreenProps['onRegister']; onSent: (email: string) => void; onBack: () => void;
}) {
  const { t } = useI18n();
  const outcomeMessage = useOutcomeMessage();
  const [email, setEmail] = useState(initialEmail);
  const [error, setError] = useState<string | null>(null);
  const firstField = useRef<HTMLInputElement | null>(null);

  useEffect(() => { firstField.current?.focus(); }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const normalized = email.trim().toLowerCase();
    if (!gmailPattern.test(normalized)) return setError(t('register.invalidEmail'));

    setError(null);
    const outcome = await onRegister(normalized);
    if (outcome === 'accepted') return onSent(normalized);
    if (outcome === 'registered') return setError(t('register.registered'));
    setError(outcomeMessage(outcome, 'register.invalid'));
  }

  return (
    <>
      {error && (
        <div className="auth-error" role="alert">
          <p className="auth-error-title">{t('register.errorTitle')}</p>
          <p>{error}</p>
        </div>
      )}

      <form className="auth-form" aria-labelledby="login-title" noValidate onSubmit={(event) => { void submit(event); }}>
        <label htmlFor="register-email">{t('register.email')}</label>
        <input ref={firstField} id="register-email" name="email" type="email" autoComplete="email" inputMode="email"
          required maxLength={254} value={email} onChange={(event) => setEmail(event.target.value)} disabled={busy} />
        <button className="button button-primary button-wide" type="submit" disabled={busy}>
          {busy ? t('login.submitting') : t('register.submit')}
        </button>
        <button className="button button-secondary button-wide auth-switch" type="button" disabled={busy} onClick={onBack}>
          {t('register.back')}
        </button>
      </form>
    </>
  );
}

function VerifyStep({ busy, email, onVerify, onResend, onChangeEmail, onVerified }: {
  busy: boolean; email: string;
  onVerify: LoginScreenProps['onVerify']; onResend: LoginScreenProps['onResend'];
  onChangeEmail: () => void; onVerified: (email: string, token: string) => void;
}) {
  const { t } = useI18n();
  const outcomeMessage = useOutcomeMessage();
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState(t('verify.sent'));
  const [cooldown, setCooldown] = useState(resendSeconds);
  const firstField = useRef<HTMLInputElement | null>(null);

  useEffect(() => { firstField.current?.focus(); }, []);
  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setTimeout(() => setCooldown((value) => value - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [cooldown]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!/^\d{6}$/.test(code)) return setError(t('verify.invalidFormat'));

    setError(null);
    setNotice('');
    const result = await onVerify(email, code);
    if (result.outcome === 'ok') return onVerified(email, result.token);
    setError(outcomeMessage(result.outcome, 'verify.invalid'));
  }

  async function resend() {
    setError(null);
    const outcome = await onResend(email);
    if (outcome === 'registered') return setError(t('register.registered'));
    if (outcome !== 'accepted') return setError(outcomeMessage(outcome, 'register.invalid'));
    setNotice(t('verify.resent'));
    setCooldown(resendSeconds);
  }

  return (
    <>
      {error && (
        <div className="auth-error" role="alert">
          <p className="auth-error-title">{t('verify.errorTitle')}</p>
          <p>{error}</p>
        </div>
      )}
      {notice && !error && <p className="auth-notice" role="status">{notice}</p>}

      <form className="auth-form" aria-labelledby="login-title" noValidate onSubmit={(event) => { void submit(event); }}>
        <label htmlFor="verify-code">{t('verify.code')}</label>
        <input ref={firstField} id="verify-code" name="code" inputMode="numeric" autoComplete="one-time-code"
          pattern="[0-9]{6}" maxLength={6} required value={code}
          onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))} disabled={busy} />
        <button className="button button-primary button-wide" type="submit" disabled={busy}>
          {busy ? t('login.submitting') : t('verify.submit')}
        </button>
        <button className="button button-secondary button-wide auth-switch" type="button"
          disabled={busy || cooldown > 0} onClick={() => { void resend(); }}>
          {cooldown > 0 ? t('verify.resendWait', { seconds: cooldown }) : t('verify.resend')}
        </button>
        <button className="auth-link" type="button" disabled={busy} onClick={onChangeEmail}>
          {t('verify.changeEmail')}
        </button>
      </form>

      <p className="auth-note">{t('verify.note')}</p>
    </>
  );
}

/** Bước 3: chỉ sau khi OTP đúng mới đặt mật khẩu, nhập lại và đồng ý quyền riêng tư. */
function PasswordStep({ busy, email, token, onComplete, onRestart }: {
  busy: boolean; email: string; token: string;
  onComplete: LoginScreenProps['onComplete']; onRestart: () => void;
}) {
  const { t } = useI18n();
  const outcomeMessage = useOutcomeMessage();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const firstField = useRef<HTMLInputElement | null>(null);

  useEffect(() => { firstField.current?.focus(); }, []);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (password.length < passwordMinLength || password.length > 128) return setError(t('register.invalidPassword'));
    if (password !== confirm) return setError(t('register.passwordMismatch'));
    if (!consent) return setError(t('register.consentRequired'));

    setError(null);
    const outcome = await onComplete(email, token, password);
    if (outcome === 'ok') return;
    if (outcome === 'invalid') return setError(t('register.verificationExpired'));
    setError(outcomeMessage(outcome, 'register.invalid'));
  }

  return (
    <>
      {error && (
        <div className="auth-error" role="alert">
          <p className="auth-error-title">{t('register.errorTitle')}</p>
          <p>{error}</p>
        </div>
      )}

      <form className="auth-form" aria-labelledby="login-title" noValidate onSubmit={(event) => { void submit(event); }}>
        <label htmlFor="register-password">{t('register.password')}</label>
        <input ref={firstField} id="register-password" name="new-password" type="password" autoComplete="new-password"
          required minLength={passwordMinLength} maxLength={128}
          value={password} onChange={(event) => setPassword(event.target.value)} disabled={busy} />
        <label htmlFor="register-confirm">{t('register.confirmPassword')}</label>
        <input id="register-confirm" name="confirm-password" type="password" autoComplete="new-password"
          required minLength={passwordMinLength} maxLength={128}
          value={confirm} onChange={(event) => setConfirm(event.target.value)} disabled={busy} />
        <div className="auth-consent">
          <input id="register-consent" name="consent" type="checkbox" required
            checked={consent} onChange={(event) => setConsent(event.target.checked)} disabled={busy} />
          <label htmlFor="register-consent">{t('register.consent')}</label>
        </div>
        <button className="button button-primary button-wide" type="submit" disabled={busy}>
          {busy ? t('login.submitting') : t('register.complete')}
        </button>
        <button className="button button-secondary button-wide auth-switch" type="button"
          disabled={busy} onClick={onRestart}>
          {t('register.backToCode')}
        </button>
      </form>
    </>
  );
}

export function LoginScreen({
  busy, message, logoutFailed, onLogin, onRegister, onResend, onVerify, onComplete, onRetryLogout,
}: LoginScreenProps) {
  const { t } = useI18n();
  const [step, setStep] = useState<Step>('login');
  const [email, setEmail] = useState('');
  const [verificationToken, setVerificationToken] = useState('');

  let heading = t('login.title');
  let subtitle = t('login.subtitle');
  if (step === 'register') {
    heading = t('register.title');
    subtitle = t('register.subtitle');
  } else if (step === 'verify') {
    heading = t('verify.title');
    subtitle = t('verify.subtitle', { email });
  } else if (step === 'password') {
    heading = t('register.completedTitle');
    subtitle = t('register.completedSubtitle', { email });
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
          <h1 id="login-title">{heading}</h1>
          <p className="auth-subtitle">{subtitle}</p>

          {step === 'login' && (
            <LoginStep busy={busy} message={message} logoutFailed={logoutFailed}
              onLogin={onLogin} onRetryLogout={onRetryLogout} onCreate={() => setStep('register')} />
          )}
          {step === 'register' && (
            <EmailStep busy={busy} initialEmail={email} onRegister={onRegister}
              onSent={(value) => { setEmail(value); setStep('verify'); }} onBack={() => setStep('login')} />
          )}
          {step === 'verify' && (
            <VerifyStep busy={busy} email={email} onVerify={onVerify} onResend={onResend}
              onChangeEmail={() => setStep('register')}
              onVerified={(value, token) => { setEmail(value); setVerificationToken(token); setStep('password'); }} />
          )}
          {step === 'password' && (
            <PasswordStep busy={busy} email={email} token={verificationToken} onComplete={onComplete}
              onRestart={() => { setVerificationToken(''); setStep('verify'); }} />
          )}
        </div>
      </main>
    </div>
  );
}
