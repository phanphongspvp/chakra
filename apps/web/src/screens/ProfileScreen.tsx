import type { SessionController } from '../hooks/useSession';
import { useApiHealth, type ApiState } from '../hooks/useApiHealth';
import { useI18n } from '../i18n/useI18n';
import type { TranslationKey } from '../i18n/dictionary';

const statusLabels: Record<ApiState, TranslationKey> = {
  loading: 'api.loading',
  ready: 'api.ready',
  unavailable: 'api.unavailable',
};

const statusDetails: Record<ApiState, TranslationKey> = {
  ready: 'api.readyDetail',
  unavailable: 'api.unavailableDetail',
  loading: 'api.loadingDetail',
};

export function ApiStatus() {
  const { t } = useI18n();
  const { state, checkAgain } = useApiHealth();

  return (
    <section className="card api-card" aria-labelledby="api-title">
      <h2 id="api-title">{t('api.title')}</h2>
      <p className="status-line" role="status" aria-live="polite">
        <span className={`status-dot ${state}`} aria-hidden="true" />
        {t(statusLabels[state])}
      </p>
      <p className="meta">{t(statusDetails[state])}</p>
      <button type="button" className="button button-secondary button-compact" disabled={state === 'loading'} onClick={checkAgain}>
        {state === 'loading' ? t('api.checking') : t('api.checkAgain')}
      </button>
    </section>
  );
}

type ProfileScreenProps = {
  session: SessionController;
};

export function ProfileScreen({ session }: ProfileScreenProps) {
  const { t } = useI18n();
  const user = session.session?.user;
  if (!user) return null;

  return (
    <div className="screen">
      <section className="screen-heading">
        <p className="eyebrow">{t('profile.eyebrow')}</p>
        <h1>{t('profile.title')}</h1>
        <p className="lede">{t('profile.lede')}</p>
      </section>

      <section className="card profile-card" aria-labelledby="profile-title">
        <span className="avatar avatar-large" role="img" aria-label={t('app.accountLabel', { username: user.username })}>
          {user.username.slice(0, 1).toUpperCase()}
        </span>
        <div>
          <h2 id="profile-title">{user.username}</h2>
          <p className="meta">{t('profile.managed')}</p>
        </div>
        <button type="button" className="button button-secondary" disabled={session.busy} onClick={() => { void session.logout(); }}>
          {session.busy ? t('profile.busy') : t('profile.logout')}
        </button>
        {session.message && <p className="form-alert" role="alert">{session.message}</p>}
      </section>

      <ApiStatus />

      <p className="privacy-note">{t('profile.privacy')}</p>
    </div>
  );
}
