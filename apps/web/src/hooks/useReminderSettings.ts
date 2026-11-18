import { useCallback, useEffect, useRef, useState } from 'react';
import type { ReminderSettings } from '@companion/shared';
import type { TranslationKey } from '../i18n/dictionary';
import {
  detectTimezone, ReminderSettingsRequestError, readReminderSettings, saveReminderSettings,
} from '../lib/reminders';

type ChangeInput = { enabled: boolean; hour?: number };

/**
 * Tùy chọn nhắc học qua email (CHAKRA-134). Chỉ đọc/ghi cấu hình của người
 * đang đăng nhập; không gửi email, không đọc dữ liệu học tập.
 */
export function useReminderSettings() {
  const [settings, setSettings] = useState<ReminderSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<TranslationKey | null>(null);
  const controller = useRef<AbortController | null>(null);

  const load = useCallback(() => {
    controller.current?.abort();
    const active = new AbortController();
    controller.current = active;
    setLoading(true);
    setError(null);
    void readReminderSettings(active.signal).then((value) => {
      if (active.signal.aborted) return;
      setSettings(value);
    }).catch((reason: unknown) => {
      if (active.signal.aborted) return;
      setError(reason instanceof ReminderSettingsRequestError && reason.status === 401
        ? 'auth.sessionExpired'
        : 'reminders.loadFailed');
    }).finally(() => {
      if (!active.signal.aborted) setLoading(false);
    });
  }, []);

  useEffect(() => {
    load();
    return () => {
      controller.current?.abort();
      controller.current = null;
    };
  }, [load]);

  async function change(input: ChangeInput) {
    if (!settings || saving) return;
    controller.current?.abort();
    const active = new AbortController();
    controller.current = active;
    setSaving(true);
    setError(null);
    try {
      const saved = await saveReminderSettings({
        enabled: input.enabled,
        hour: input.hour ?? settings.hour,
        timezone: detectTimezone(),
      }, active.signal);
      if (!active.signal.aborted) setSettings(saved);
    } catch (reason: unknown) {
      if (active.signal.aborted) return;
      if (reason instanceof ReminderSettingsRequestError && reason.status === 401) {
        setError('auth.sessionExpired');
      } else if (reason instanceof ReminderSettingsRequestError && reason.code === 'email_missing') {
        setError('reminders.emailMissing');
      } else {
        setError('reminders.saveFailed');
      }
    } finally {
      if (!active.signal.aborted) setSaving(false);
    }
  }

  return { settings, loading, saving, error, retry: load, change };
}
