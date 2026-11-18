import { useReminderSettings } from '../hooks/useReminderSettings';
import { useI18n } from '../i18n/useI18n';

const HOURS = Array.from({ length: 13 }, (_, index) => index + 8);

/** Mục bật/tắt nhắc học qua email trong Hồ sơ (CHAKRA-134). */
export function ReminderSettings() {
  const { t } = useI18n();
  const { settings, loading, saving, error, retry, change } = useReminderSettings();

  return (
    <section className="profile-section reminder-settings" aria-labelledby="reminders-title">
      <h2 id="reminders-title" className="profile-section-title">{t('reminders.title')}</h2>

      {loading && <p className="profile-section-body" role="status">{t('reminders.loading')}</p>}

      {!loading && !settings && (
        <>
          <p className="form-alert" role="alert">{t(error ?? 'reminders.loadFailed')}</p>
          <button type="button" className="button button-secondary button-compact" onClick={retry}>
            {t('common.retry')}
          </button>
        </>
      )}

      {settings && (settings.email ? (
        <>
          <p className="profile-section-body reminder-email">{t('reminders.email', { email: settings.email })}</p>
          <label className="reminder-toggle">
            <input
              type="checkbox"
              checked={settings.enabled}
              disabled={saving}
              onChange={(event) => { void change({ enabled: event.target.checked }); }}
            />
            <span>{t('reminders.enable')}</span>
          </label>

          <div className="reminder-hour-row">
            <label className="reminder-hour" htmlFor="reminder-hour">{t('reminders.hour')}</label>
            <select
              id="reminder-hour"
              className="reminder-hour-select"
              value={settings.hour}
              disabled={saving}
              onChange={(event) => { void change({ enabled: settings.enabled, hour: Number(event.target.value) }); }}
            >
              {HOURS.map((hour) => (
                <option key={hour} value={hour}>{t('reminders.hourValue', { hour })}</option>
              ))}
            </select>
          </div>

          <p className="profile-section-body reminder-hint">{t('reminders.hint')}</p>
          {saving && <p className="reminder-saving" role="status">{t('reminders.saving')}</p>}
          {error && <p className="form-alert reminder-error" role="alert">{t(error)}</p>}
        </>
      ) : (
        <p className="profile-section-body reminder-no-email">{t('reminders.noEmail')}</p>
      ))}
    </section>
  );
}
