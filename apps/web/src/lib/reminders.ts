import { reminderSettingsSchema } from '@companion/shared';
import { apiUrl } from './api';

export class ReminderSettingsRequestError extends Error {
  constructor(public status: number, public code?: string) {
    super('Không thể lưu tùy chọn nhắc học.');
  }
}

async function request(path: string, init: RequestInit, signal: AbortSignal) {
  const response = await fetch(apiUrl(path), {
    credentials: 'include',
    cache: 'no-store',
    ...init,
    signal: AbortSignal.any([signal, AbortSignal.timeout(7000)]),
  });
  if (!response.ok) {
    const body = await response.json().catch(() => null) as { code?: unknown } | null;
    throw new ReminderSettingsRequestError(response.status, typeof body?.code === 'string' ? body.code : undefined);
  }
  return reminderSettingsSchema.parse(await response.json());
}

export function readReminderSettings(signal: AbortSignal) {
  return request('/reminders', { headers: { Accept: 'application/json' } }, signal);
}

export function saveReminderSettings(input: { enabled: boolean; hour: number; timezone: string }, signal: AbortSignal) {
  return request('/reminders', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  }, signal);
}

/** Múi giờ IANA của trình duyệt; dùng UTC nếu môi trường không cung cấp. */
export function detectTimezone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}
