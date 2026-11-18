import type { SessionController } from '../hooks/useSession';
import { useApiHealth, type ApiState } from '../hooks/useApiHealth';
import { useI18n } from '../i18n/useI18n';
import type { TranslationKey } from '../i18n/dictionary';
import { ReminderSettings } from '../components/ReminderSettings';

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
    <section className="profile-section" aria-labelledby="api-title">
      <h2 id="api-title" className="profile-section-title">{t('api.title')}</h2>
      <p className="profile-api-status" role="status" aria-live="polite">
        <span className={`status-dot ${state}`} aria-hidden="true" />
        {t(statusLabels[state])}
      </p>
      <p className="profile-section-body">{t(statusDetails[state])}</p>
      <button type="button" className="button button-secondary button-compact profile-api-check"
        disabled={state === 'loading'} onClick={checkAgain}>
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
    <div className="screen profile-screen">
      <section className="profile-account" aria-labelledby="profile-title">
        <span className="avatar avatar-profile" aria-hidden="true">
          {user.username.slice(0, 1).toUpperCase()}
        </span>
        <div className="profile-account-copy">
          <h1 className="profile-username" id="profile-title">{user.username}</h1>
          <p className="profile-managed">{t('profile.managed')}</p>
        </div>
      </section>

      <button type="button" className="button button-primary profile-logout" disabled={session.busy}
        onClick={() => { void session.logout(); }}>
        {session.busy ? t('profile.busy') : t('profile.logout')}
      </button>
      {session.message && <p className="form-alert" role="alert">{session.message}</p>}

      <ApiStatus />

      <ReminderSettings />

      <section className="profile-section" aria-labelledby="privacy-title">
        <h2 id="privacy-title" className="profile-section-title">{t('profile.privacyTitle')}</h2>
        <p className="profile-section-body profile-privacy-note">{t('profile.privacy')}</p>
      </section>
    </div>
  );
}
