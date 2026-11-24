import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { provisionAccount, setAccountEmail } from '../auth/accounts.js';
import { databaseUrl, openDatabase, type Database } from '../db/database.js';
import { createAdminPool, migratePrisma } from '../test-database.js';
import { fakeEmailProvider, type EmailProvider } from '../email/provider.js';
import { sendDueReminders } from './service.js';

const base = new URL(databaseUrl(process.env.TEST_DATABASE_URL));
if (!base.pathname.endsWith('_test')) throw new Error('TEST_DATABASE_URL phải có hậu tố _test.');
const name = `chakra_sender_test_${randomUUID().replaceAll('-', '')}`;
const isolated = new URL(base);
isolated.pathname = `/${name}`;

// 02:00 UTC = 09:00 tại Asia/Ho_Chi_Minh.
const MORNING = new Date('2026-11-18T02:00:00.000Z');
const APP_URL = 'https://app.example/practice';
const API_URL = 'https://api.example';

describe('bộ gửi nhắc học trên PostgreSQL thật', () => {
  let admin: Pool;
  let sql: Pool;
  let database: Database;
  let created = false;
  let userA: string;
  let userB: string;
  let userC: string;

  beforeAll(async () => {
    admin = createAdminPool(base.href);
    await admin.query(`CREATE DATABASE "${name}"`);
    created = true;
    migratePrisma(isolated.href);
    database = await openDatabase(isolated.href);
    sql = createAdminPool(isolated.href);
    userA = await provisionAccount(database, 'sender_user_a', 'fake-sender-testing-password-123');
    userB = await provisionAccount(database, 'sender_user_b', 'fake-sender-testing-password-123');
    userC = await provisionAccount(database, 'sender_user_c', 'fake-sender-testing-password-123');
    await setAccountEmail(database, 'sender_user_a', 'sender.a@example.com');
    await setAccountEmail(database, 'sender_user_b', 'sender.b@example.com');
    await setAccountEmail(database, 'sender_user_c', 'sender.c@example.com');
  }, 20000);
  beforeEach(async () => {
    await sql.query('DELETE FROM reminder_deliveries');
    await sql.query('DELETE FROM conversations');
    await sql.query('UPDATE users SET reminder_enabled = false, reminder_hour = NULL, reminder_timezone = NULL, reminder_consent_at = NULL, reminder_unsubscribe_hash = NULL');
  });
  afterAll(async () => {
    await database?.$disconnect();
    await sql?.end();
    try { if (created) await admin.query(`DROP DATABASE "${name}" WITH (FORCE)`); }
    finally { await admin?.end(); }
  });

  const enable = (userId: string, hour = 9) => sql.query(
    'UPDATE users SET reminder_enabled = true, reminder_hour = $2, reminder_timezone = $3, reminder_consent_at = CURRENT_TIMESTAMP WHERE id = $1',
    [userId, hour, 'Asia/Ho_Chi_Minh'],
  );
  const run = (provider: EmailProvider = fakeEmailProvider(), now = MORNING) => sendDueReminders({
    database, provider, now, appUrl: APP_URL, publicApiUrl: API_URL,
  });

  it('gửi đúng một email trong ngày và không gửi lặp khi chạy lại', async () => {
    await enable(userA);
    const provider = fakeEmailProvider();
    expect(await run(provider)).toEqual({ due: 1, sent: 1, failed: 0, skipped: 0 });
    expect(provider.messages).toHaveLength(1);
    expect(provider.messages[0]?.to).toBe('sender.a@example.com');
    expect(provider.messages[0]?.headers?.['List-Unsubscribe']).toMatch(/^<https:\/\/api\.example\/reminders\/unsubscribe\?token=[a-f0-9]{64}>$/);

    expect(await run(provider)).toEqual({ due: 0, sent: 0, failed: 0, skipped: 0 });
    expect(provider.messages).toHaveLength(1);
    const deliveries = await sql.query('SELECT status FROM reminder_deliveries WHERE user_id = $1', [userA]);
    expect(deliveries.rows).toEqual([{ status: 'sent' }]);
  });

  it('chỉ bỏ qua người đã có lượt luyện trong ngày địa phương', async () => {
    await enable(userA);
    await enable(userB);
    await enable(userC);
    const sessionB = await sql.query("INSERT INTO conversations (user_id, created_at, topic, level) VALUES ($1, $2, 'morning-routines', 'A1') RETURNING id", [userB, '2026-11-18T02:30:00.000Z']);
    await sql.query("INSERT INTO conversation_turns (session_id, turn_id, input, status, answer) VALUES ($1, $2, 'Good morning', 'replied', 'Hello')", [sessionB.rows[0].id, randomUUID()]);
    // Buổi mới chưa có lượt không tính là đã luyện (cùng quy ước GET /progress).
    await sql.query("INSERT INTO conversations (user_id, created_at, topic, level) VALUES ($1, $2, 'hobbies', 'B1')", [userC, '2026-11-18T02:30:00.000Z']);

    const provider = fakeEmailProvider();
    expect(await run(provider)).toEqual({ due: 2, sent: 2, failed: 0, skipped: 0 });
    expect(provider.messages.map((message) => message.to).sort()).toEqual(['sender.a@example.com', 'sender.c@example.com']);
    expect((await sql.query('SELECT 1 FROM reminder_deliveries WHERE user_id = $1', [userB])).rowCount).toBe(0);
    expect((await sql.query('SELECT 1 FROM reminder_deliveries WHERE user_id = $1', [userC])).rowCount).toBe(1);
  });

  it('không gửi ngoài khung 08:00–20:59 theo giờ người dùng', async () => {
    await enable(userA, 20);
    const provider = fakeEmailProvider();
    // 14:00 UTC = 21:00 tại Asia/Ho_Chi_Minh.
    expect(await run(provider, new Date('2026-11-18T14:00:00.000Z'))).toEqual({ due: 0, sent: 0, failed: 0, skipped: 0 });
    expect(provider.messages).toHaveLength(0);
  });

  it('lỗi nhà cung cấp được ghi nhận và không tự thử lại trong ngày', async () => {
    await enable(userA);
    const provider: EmailProvider = { send: async () => { throw new Error('mạng lỗi'); } };
    expect(await run(provider)).toEqual({ due: 1, sent: 0, failed: 1, skipped: 0 });
    const deliveries = await sql.query('SELECT status, failure_code FROM reminder_deliveries WHERE user_id = $1', [userA]);
    expect(deliveries.rows).toEqual([{ status: 'failed', failure_code: 'unknown' }]);
    const retry = fakeEmailProvider();
    expect(await run(retry)).toEqual({ due: 0, sent: 0, failed: 0, skipped: 0 });
    expect(retry.messages).toHaveLength(0);
  });

  it('không gửi email chứa ghi chú hay bản chép lời', async () => {
    await enable(userA);
    const session = await sql.query("INSERT INTO conversations (user_id, created_at, topic, level) VALUES ($1, $2, 'hobbies', 'B1') RETURNING id", [userA, '2026-11-17T02:00:00.000Z']);
    const sessionId = session.rows[0].id as string;
    await sql.query('INSERT INTO conversation_notes (session_id, content) VALUES ($1, $2)', [sessionId, 'Bí mật ghi chú người học']);
    await sql.query("INSERT INTO conversation_turns (session_id, turn_id, input, status, answer) VALUES ($1, $2, 'Bí mật bản chép lời', 'replied', 'Một câu trả lời')", [sessionId, randomUUID()]);

    const provider = fakeEmailProvider();
    await run(provider);
    const message = provider.messages[0];
    if (!message) throw new Error('Không có thư để kiểm tra.');
    expect(message.text).not.toContain('Bí mật');
    expect(message.html).not.toContain('Bí mật');
    expect(message.text).toContain(APP_URL);
  });

  it('bản ghi đang giữ chỗ cũng chặn gửi lần hai', async () => {
    await enable(userA);
    await sql.query("INSERT INTO reminder_deliveries (user_id, local_date, status) VALUES ($1, '2026-11-18', 'sending')", [userA]);
    const provider = fakeEmailProvider();
    expect(await run(provider)).toEqual({ due: 0, sent: 0, failed: 0, skipped: 0 });
    expect(provider.messages).toHaveLength(0);
  });
});
