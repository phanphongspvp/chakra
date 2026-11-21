import { createHash, randomBytes } from 'node:crypto';
import { reminderSettingsSchema, type ReminderSettings } from '@companion/shared';
import type { Database } from '../db/database.js';
import { buildReminderMessage } from './email.js';
import { ReminderProviderError, type ReminderEmailProvider } from './provider.js';
import { isSendableHour, localClock } from './time.js';

const DEFAULT_HOUR = 19;
const TOKEN_PATTERN = /^[a-f0-9]{64}$/;

export class ReminderSettingsError extends Error {
  constructor(public code: 'email_missing' | 'timezone_required') {
    super(code);
  }
}

type ReminderUpdate = { enabled: boolean; hour?: number | undefined; timezone?: string | undefined };

export function hashUnsubscribeToken(token: string) {
  return createHash('sha256').update(token).digest('hex');
}

// Token hủy mới cho mỗi lần gửi; chỉ lưu SHA-256 nên không đọc lại được token cũ.
export async function rotateUnsubscribeToken(database: Database, userId: string) {
  const token = randomBytes(32).toString('hex');
  await database.user.update({
    where: { id: userId },
    data: { reminderUnsubscribeHash: hashUnsubscribeToken(token) },
  });
  return token;
}

export function remindersService(database: Database) {
  const select = {
    reminderEnabled: true,
    reminderHour: true,
    reminderTimezone: true,
    account: { select: { email: true } },
  } as const;

  async function read(userId: string): Promise<ReminderSettings> {
    const user = await database.user.findUniqueOrThrow({ where: { id: userId }, select });
    return reminderSettingsSchema.parse({
      enabled: user.reminderEnabled,
      hour: user.reminderHour ?? DEFAULT_HOUR,
      timezone: user.reminderTimezone,
      email: user.account?.email ?? null,
    });
  }

  async function update(userId: string, input: ReminderUpdate): Promise<ReminderSettings> {
    const current = await database.user.findUniqueOrThrow({ where: { id: userId }, select });
    const email = current.account?.email ?? null;
    if (input.enabled && !email) throw new ReminderSettingsError('email_missing');
    const timezone = input.timezone ?? current.reminderTimezone;
    if (input.enabled && !timezone) throw new ReminderSettingsError('timezone_required');
    const data = {
      reminderEnabled: input.enabled,
      reminderHour: input.hour ?? current.reminderHour ?? DEFAULT_HOUR,
      reminderTimezone: timezone,
      reminderConsentAt: input.enabled ? new Date() : null,
    };
    await database.user.update({
      where: { id: userId },
      data: input.enabled ? data : { ...data, reminderUnsubscribeHash: null },
    });
    return read(userId);
  }

  async function findUnsubscribeTarget(token: string) {
    if (!TOKEN_PATTERN.test(token)) return false;
    return (await database.user.count({ where: { reminderUnsubscribeHash: hashUnsubscribeToken(token) } })) === 1;
  }

  async function unsubscribe(token: string) {
    if (!TOKEN_PATTERN.test(token)) return false;
    const result = await database.user.updateMany({
      where: { reminderUnsubscribeHash: hashUnsubscribeToken(token) },
      data: { reminderEnabled: false, reminderConsentAt: null, reminderUnsubscribeHash: null },
    });
    return result.count === 1;
  }

  return { read, update, findUnsubscribeTarget, unsubscribe };
}

export type DueReminder = {
  userId: string;
  email: string;
  localDate: string;
};

async function practicedOn(database: Database, userId: string, timezone: string, localDate: string) {
  const rows = await database.$queryRaw<{ practiced: boolean }[]>`
    SELECT EXISTS (
      SELECT 1 FROM conversations c
      WHERE c.user_id = ${userId}::uuid
        AND (
          (c.created_at AT TIME ZONE ${timezone})::date = ${localDate}::date
          OR (c.ended_at AT TIME ZONE ${timezone})::date = ${localDate}::date
        )
        AND EXISTS (SELECT 1 FROM conversation_turns t WHERE t.session_id = c.id)
    ) AS practiced
  `;
  return rows[0]?.practiced === true;
}

export async function findDueReminders(database: Database, now: Date): Promise<DueReminder[]> {
  const candidates = await database.user.findMany({
    where: {
      reminderEnabled: true,
      reminderHour: { not: null },
      reminderTimezone: { not: null },
      account: { is: { email: { not: null }, active: true } },
    },
    select: {
      id: true,
      reminderHour: true,
      reminderTimezone: true,
      account: { select: { email: true } },
    },
  });
  const due: DueReminder[] = [];
  for (const candidate of candidates) {
    const { reminderHour, reminderTimezone } = candidate;
    const email = candidate.account?.email;
    if (reminderHour === null || reminderTimezone === null || !email) continue;
    const clock = localClock(reminderTimezone, now);
    if (clock.hour !== reminderHour || !isSendableHour(clock.hour)) continue;
    if (await practicedOn(database, candidate.id, reminderTimezone, clock.date)) continue;
    const localDate = new Date(`${clock.date}T00:00:00.000Z`);
    const delivered = await database.reminderDelivery.findUnique({
      where: { userId_localDate: { userId: candidate.id, localDate } },
      select: { id: true },
    });
    if (delivered) continue;
    due.push({ userId: candidate.id, email, localDate: clock.date });
  }
  return due;
}

function isUniqueViolation(error: unknown) {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2002';
}

function failureCode(error: unknown) {
  return error instanceof ReminderProviderError ? error.code : 'unknown';
}

export type SendResult = { due: number; sent: number; failed: number; skipped: number };

/** Gửi tối đa một email mỗi người trong ngày địa phương; lỗi/kết quả chưa rõ không tự thử lại. */
export async function sendDueReminders({
  database, provider, now = new Date(), appUrl, publicApiUrl,
}: {
  database: Database;
  provider: ReminderEmailProvider;
  now?: Date;
  appUrl: string;
  publicApiUrl: string;
}): Promise<SendResult> {
  const due = await findDueReminders(database, now);
  const result: SendResult = { due: due.length, sent: 0, failed: 0, skipped: 0 };
  for (const person of due) {
    let deliveryId: bigint;
    try {
      const delivery = await database.reminderDelivery.create({
        data: {
          userId: person.userId,
          localDate: new Date(`${person.localDate}T00:00:00.000Z`),
          status: 'sending',
        },
        select: { id: true },
      });
      deliveryId = delivery.id;
    } catch (error) {
      // Một tiến trình khác đã giữ chỗ ngày này; không gửi lần hai.
      if (isUniqueViolation(error)) { result.skipped += 1; continue; }
      throw error;
    }
    try {
      const token = await rotateUnsubscribeToken(database, person.userId);
      const message = buildReminderMessage({
        to: person.email,
        appUrl,
        unsubscribeUrl: `${publicApiUrl}/reminders/unsubscribe?token=${token}`,
      });
      const sent = await provider.send(message);
      await database.reminderDelivery.update({
        where: { id: deliveryId },
        data: { status: 'sent', providerMessageId: sent.id },
      });
      result.sent += 1;
    } catch (error) {
      await database.reminderDelivery.update({
        where: { id: deliveryId },
        data: { status: 'failed', failureCode: failureCode(error) },
      });
      result.failed += 1;
    }
  }
  return result;
}
