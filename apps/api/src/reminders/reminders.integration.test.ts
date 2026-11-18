import { randomBytes, randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { reminderSettingsSchema } from '@companion/shared';
import { buildApp } from '../app.js';
import { authConfig } from '../auth/config.js';
import { provisionAccount, setAccountEmail } from '../auth/accounts.js';
import { tokenHash } from '../auth/service.js';
import { databaseUrl, openDatabase, type Database } from '../db/database.js';
import { createAdminPool, migratePrisma } from '../test-database.js';
import { rotateUnsubscribeToken } from './service.js';

const base = new URL(databaseUrl(process.env.TEST_DATABASE_URL));
if (!base.pathname.endsWith('_test')) throw new Error('TEST_DATABASE_URL phải có hậu tố _test.');
const name = `chakra_reminders_test_${randomUUID().replaceAll('-', '')}`;
const isolated = new URL(base);
isolated.pathname = `/${name}`;
const origin = 'http://localhost:5173';

describe('nhắc học qua email trên PostgreSQL thật', () => {
  let admin: Pool;
  let sql: Pool;
  let database: Database;
  let app: ReturnType<typeof buildApp>;
  let created = false;
  let cookieA: string;
  let cookieB: string;
  let cookieNoEmail: string;
  let userIdA: string;
  const headers = (cookie = cookieA) => ({ origin, 'content-type': 'application/json', cookie });

  beforeAll(async () => {
    admin = createAdminPool(base.href);
    await admin.query(`CREATE DATABASE "${name}"`);
    created = true;
    migratePrisma(isolated.href);
    database = await openDatabase(isolated.href);
    sql = createAdminPool(isolated.href);
    const cookies: string[] = [];
    const ids: string[] = [];
    for (const username of ['reminders_user_a', 'reminders_user_b', 'reminders_user_c']) {
      const userId = await provisionAccount(database, username, 'fake-reminders-testing-password-123');
      const token = randomBytes(32).toString('hex');
      await sql.query("INSERT INTO auth_sessions (token_hash, user_id, expires_at) VALUES ($1, $2, CURRENT_TIMESTAMP + interval '1 hour')", [tokenHash(token), userId]);
      cookies.push(`chakra-session=${token}`);
      ids.push(userId);
    }
    [cookieA, cookieB, cookieNoEmail] = cookies as [string, string, string];
    [userIdA] = ids as [string, string, string];
    await setAccountEmail(database, 'reminders_user_a', 'Learner.A@Example.com');
    await setAccountEmail(database, 'reminders_user_b', 'learner.b@example.com');
  }, 20000);
  beforeEach(async () => {
    await sql.query('UPDATE users SET reminder_enabled = false, reminder_hour = NULL, reminder_timezone = NULL, reminder_consent_at = NULL, reminder_unsubscribe_hash = NULL');
    app = buildApp({ logger: false }, await openDatabase(isolated.href), authConfig({ APP_ORIGIN: origin }));
    await app.ready();
  });
  afterEach(async () => { await app?.close(); });
  afterAll(async () => {
    await database?.$disconnect();
    await sql?.end();
    try { if (created) await admin.query(`DROP DATABASE "${name}" WITH (FORCE)`); }
    finally { await admin?.end(); }
  });

  const read = async (cookie = cookieA) => {
    const response = await app.inject({ url: '/reminders', headers: headers(cookie) });
    expect(response.statusCode).toBe(200);
    return reminderSettingsSchema.parse(response.json());
  };
  const patch = (payload: object, options: { cookie?: string; origin?: string; contentType?: string } = {}) => app.inject({
    method: 'PATCH', url: '/reminders',
    headers: {
      origin: options.origin ?? origin,
      ...(options.contentType === undefined ? { 'content-type': 'application/json' } : { 'content-type': options.contentType }),
      cookie: options.cookie ?? cookieA,
    },
    payload,
  });

  it('mặc định tắt và trả email đã chuẩn hóa của đúng người dùng', async () => {
    expect(await read()).toEqual({ enabled: false, hour: 19, timezone: null, email: 'learner.a@example.com' });
    expect(await read(cookieB)).toEqual({ enabled: false, hour: 19, timezone: null, email: 'learner.b@example.com' });
  });

  it('chỉ bật được khi người dùng gửi đủ giờ và múi giờ, và lưu mốc đồng ý', async () => {
    expect((await patch({ enabled: true })).statusCode).toBe(400);

    const enabled = await patch({ enabled: true, hour: 9, timezone: 'Asia/Ho_Chi_Minh' });
    expect(enabled.statusCode).toBe(200);
    expect(reminderSettingsSchema.parse(enabled.json())).toEqual({
      enabled: true, hour: 9, timezone: 'Asia/Ho_Chi_Minh', email: 'learner.a@example.com',
    });
    const stored = await sql.query('SELECT reminder_enabled, reminder_hour, reminder_consent_at IS NOT NULL AS consented FROM users WHERE id = $1', [userIdA]);
    expect(stored.rows[0]).toEqual({ reminder_enabled: true, reminder_hour: 9, consented: true });
    expect(await read(cookieB)).toEqual({ enabled: false, hour: 19, timezone: null, email: 'learner.b@example.com' });

    const disabled = await patch({ enabled: false });
    expect(disabled.statusCode).toBe(200);
    expect(reminderSettingsSchema.parse(disabled.json()).enabled).toBe(false);
    const cleared = await sql.query('SELECT reminder_enabled, reminder_consent_at, reminder_unsubscribe_hash FROM users WHERE id = $1', [userIdA]);
    expect(cleared.rows[0]).toEqual({ reminder_enabled: false, reminder_consent_at: null, reminder_unsubscribe_hash: null });
  });

  it('từ chối bật khi tài khoản chưa có email', async () => {
    const response = await patch({ enabled: true, hour: 19, timezone: 'Asia/Ho_Chi_Minh' }, { cookie: cookieNoEmail });
    expect(response.statusCode).toBe(409);
    expect(response.json()).toMatchObject({ code: 'email_missing' });
    expect((await read(cookieNoEmail)).email).toBeNull();
  });

  it('từ chối dữ liệu sai, sai origin, thiếu content-type và thiếu phiên', async () => {
    expect((await patch({ enabled: false, hour: 21 })).statusCode).toBe(400);
    expect((await patch({ enabled: false, hour: 7 })).statusCode).toBe(400);
    expect((await patch({ enabled: false, hour: 19.5 })).statusCode).toBe(400);
    expect((await patch({ enabled: false, timezone: 'Không/Phải/Múi/Giờ' })).statusCode).toBe(400);
    expect((await patch({ enabled: false, email: 'x@example.com' })).statusCode).toBe(400);
    expect((await patch({ enabled: false }, { origin: 'https://attacker.example' })).statusCode).toBe(403);
    expect((await patch({ enabled: false }, { contentType: 'text/plain' })).statusCode).toBe(403);
    expect((await app.inject({ url: '/reminders', headers: { origin } })).statusCode).toBe(401);
    expect((await read()).enabled).toBe(false);
  });

  it('link hủy chỉ tắt đúng tài khoản và chỉ POST mới có hiệu lực', async () => {
    await patch({ enabled: true, hour: 19, timezone: 'Asia/Ho_Chi_Minh' });
    await patch({ enabled: true, hour: 19, timezone: 'Asia/Ho_Chi_Minh' }, { cookie: cookieB });
    const token = await rotateUnsubscribeToken(database, userIdA);

    const page = await app.inject({ method: 'GET', url: `/reminders/unsubscribe?token=${token}` });
    expect(page.statusCode).toBe(200);
    expect(page.headers['content-type']).toContain('text/html');
    expect(page.body).toContain('Hủy nhận nhắc học');
    expect((await read()).enabled).toBe(true);

    const unsubscribed = await app.inject({
      method: 'POST', url: `/reminders/unsubscribe?token=${token}`,
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
    });
    expect(unsubscribed.statusCode).toBe(200);
    expect((await read()).enabled).toBe(false);
    expect((await read(cookieB)).enabled).toBe(true);

    expect((await app.inject({ method: 'POST', url: `/reminders/unsubscribe?token=${token}` })).statusCode).toBe(404);
    expect((await app.inject({ method: 'GET', url: '/reminders/unsubscribe?token=khong-hop-le' })).statusCode).toBe(404);
  });
});
