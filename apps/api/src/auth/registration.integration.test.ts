import { randomUUID } from 'node:crypto';
import { Writable } from 'node:stream';
import type { Pool } from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { sessionResponseSchema, verificationResponseSchema } from '@companion/shared';
import { buildApp } from '../app.js';
import { databaseUrl, openDatabase, type Database } from '../db/database.js';
import { createAdminPool, migratePrisma } from '../test-database.js';
import { fakeEmailProvider } from '../email/provider.js';
import { authConfig } from './config.js';
import { verifyPassword } from './password.js';

const base = new URL(databaseUrl(process.env.TEST_DATABASE_URL));
if (!base.pathname.endsWith('_test')) throw new Error('TEST_DATABASE_URL phải có hậu tố _test.');
const name = `chakra_registration_test_${randomUUID().replaceAll('-', '')}`;
const isolated = new URL(base);
isolated.pathname = `/${name}`;

const origin = 'http://localhost:5173';
const headers = { origin, 'content-type': 'application/json' };
const password = 'fake-testing-password-only-123';
const start = new Date('2026-11-21T09:00:00.000Z');

describe('đăng ký công khai email → OTP → mật khẩu trên PostgreSQL thật', () => {
  let admin: Pool;
  let sql: Pool;
  let database: Database;
  let app: Awaited<ReturnType<typeof buildApp>>;
  let provider: ReturnType<typeof fakeEmailProvider>;
  let clock = start;
  let created = false;

  async function build() {
    const client = await openDatabase(isolated.href);
    const instance = buildApp({}, client, authConfig({ APP_ORIGIN: origin }), {
      emailProvider: provider,
      now: () => clock,
    });
    await instance.ready();
    return instance;
  }

  const register = (email: string) => app.inject({
    method: 'POST', url: '/auth/register', headers, payload: { email },
  });
  const resend = (email: string) => app.inject({
    method: 'POST', url: '/auth/register/resend', headers, payload: { email },
  });
  const verify = (email: string, code: string) => app.inject({
    method: 'POST', url: '/auth/register/verify', headers, payload: { email, code },
  });
  const complete = (email: string, verificationToken: string, body: Record<string, unknown> = {}) => app.inject({
    method: 'POST', url: '/auth/register/complete', headers,
    payload: { email, verificationToken, password, consent: true, ...body },
  });
  const codeFrom = (index = provider.messages.length - 1) => {
    const match = provider.messages[index]?.text.match(/\b(\d{6})\b/);
    if (!match) throw new Error('Thư xác minh không có mã 6 chữ số.');
    return match[1]!;
  };
  const tokenFor = async (email: string, code = codeFrom()) => {
    const response = await verify(email, code);
    expect(response.statusCode).toBe(200);
    return verificationResponseSchema.parse(response.json()).verificationToken;
  };
  const accounts = async () => (await sql.query<{ count: string }>('SELECT count(*) FROM user_accounts')).rows[0]!.count;

  beforeAll(async () => {
    admin = createAdminPool(base.href);
    await admin.query(`CREATE DATABASE "${name}"`);
    created = true;
    migratePrisma(isolated.href);
    database = await openDatabase(isolated.href);
    sql = createAdminPool(isolated.href);
  }, 20000);
  beforeEach(async () => {
    await sql.query('DELETE FROM pending_registrations');
    await sql.query('DELETE FROM registration_throttles');
    await sql.query('DELETE FROM auth_sessions');
    await sql.query('DELETE FROM user_accounts');
    await sql.query('DELETE FROM users');
    provider = fakeEmailProvider();
    clock = start;
    app = await build();
  });
  afterEach(async () => { await app?.close(); });
  afterAll(async () => {
    await database?.$disconnect();
    await sql?.end();
    try { if (created) await admin.query(`DROP DATABASE "${name}" WITH (FORCE)`); }
    finally { await admin?.end(); }
  });

  it('email đã có tài khoản trả 409 và không gửi thư', async () => {
    const email = 'learner.one@gmail.com';
    const token = await (async () => {
      await register(email);
      return tokenFor(email);
    })();
    expect((await complete(email, token)).statusCode).toBe(200);
    provider.messages.length = 0;

    const first = await register(email);
    const second = await register(email);

    expect(first.statusCode).toBe(409);
    expect(first.json()).toEqual({
      code: 'email_registered', message: 'Email này đã được đăng ký. Vui lòng dùng email khác.',
    });
    expect(second.statusCode).toBe(409);
    expect(provider.messages).toHaveLength(0);
    expect(await accounts()).toBe('1');
  });

  it('email mới chỉ tạo bản chờ, chưa có mật khẩu và chưa có tài khoản', async () => {
    const email = 'learner.one@gmail.com';
    const response = await register(email);

    expect(response.statusCode).toBe(202);
    expect(provider.messages).toHaveLength(1);
    expect(provider.messages[0]?.to).toBe(email);
    expect(provider.messages[0]?.headers).toBeUndefined();
    expect(await accounts()).toBe('0');

    const pending = await sql.query<{ code_hash: string; verified_at: Date | null }>(
      'SELECT code_hash, verified_at FROM pending_registrations WHERE email = $1', [email]);
    expect(pending.rows).toHaveLength(1);
    expect(pending.rows[0]?.verified_at).toBeNull();
    const code = codeFrom();
    expect(pending.rows[0]?.code_hash).not.toContain(code);
    expect(await verifyPassword(pending.rows[0]!.code_hash, code)).toBe(true);
    const columns = await sql.query<{ column_name: string }>(
      "SELECT column_name FROM information_schema.columns WHERE table_name = 'pending_registrations'");
    expect(columns.rows.map((row) => row.column_name)).not.toContain('password_hash');
  });

  it('OTP đúng trả token xác minh, chưa tạo tài khoản hay phiên', async () => {
    const email = 'learner.one@gmail.com';
    await register(email);
    const response = await verify(email, codeFrom());

    expect(response.statusCode).toBe(200);
    expect(response.headers['set-cookie']).toBeUndefined();
    const token = verificationResponseSchema.parse(response.json()).verificationToken;
    expect(token).toMatch(/^[a-f0-9]{64}$/);
    expect(await accounts()).toBe('0');

    const row = await sql.query<{ verified_at: Date | null; verification_token_hash: string | null }>(
      'SELECT verified_at, verification_token_hash FROM pending_registrations WHERE email = $1', [email]);
    expect(row.rows[0]?.verified_at).toBeInstanceOf(Date);
    expect(row.rows[0]?.verification_token_hash).not.toBe(token);
    expect(row.rows[0]?.verification_token_hash).toMatch(/^[a-f0-9]{64}$/);

    // Mã cũ không dùng lại được sau khi đã xác minh.
    expect((await verify(email, codeFrom())).statusCode).toBe(400);
  });

  it('token + mật khẩu + đồng ý mới tạo tài khoản và phiên; token dùng một lần', async () => {
    const email = 'learner.one@gmail.com';
    await register(email);
    const token = await tokenFor(email);
    const response = await complete(email, token);

    expect(response.statusCode).toBe(200);
    expect(sessionResponseSchema.parse(response.json()).user.username).toBe(email);
    const cookie = String(response.headers['set-cookie']).split(';')[0]!;
    expect(await accounts()).toBe('1');

    const account = await sql.query<{
      email: string; email_verified_at: Date; terms_accepted_at: Date; password_hash: string;
    }>('SELECT email, email_verified_at, terms_accepted_at, password_hash FROM user_accounts WHERE username = $1', [email]);
    expect(account.rows[0]?.email).toBe(email);
    expect(account.rows[0]?.email_verified_at).toBeInstanceOf(Date);
    expect(account.rows[0]?.terms_accepted_at).toBeInstanceOf(Date);
    expect(await verifyPassword(account.rows[0]!.password_hash, password)).toBe(true);

    expect((await complete(email, token)).statusCode).toBe(400);
    const pending = await sql.query('SELECT count(*) FROM pending_registrations');
    expect(pending.rows[0]!.count).toBe('0');

    const me = await app.inject({ method: 'GET', url: '/auth/me', headers: { cookie } });
    expect(me.statusCode).toBe(200);
    const reminders = await app.inject({ method: 'GET', url: '/reminders', headers: { cookie } });
    expect(reminders.json()).toMatchObject({ email });
    const login = await app.inject({
      method: 'POST', url: '/auth/login', headers, payload: { identifier: email, password },
    });
    expect(login.statusCode).toBe(200);
    const wrong = await app.inject({
      method: 'POST', url: '/auth/login', headers, payload: { identifier: email, password: 'wrong-fake-password-123' },
    });
    expect(wrong.statusCode).toBe(401);
  });

  it('token sai, hết hạn, thiếu đồng ý hoặc mật khẩu chưa hợp lệ không tạo tài khoản', async () => {
    const email = 'learner.one@gmail.com';
    await register(email);
    const token = await tokenFor(email);

    expect((await complete(email, 'b'.repeat(64))).statusCode).toBe(400);
    expect((await complete(email, token, { consent: false })).statusCode).toBe(400);
    expect((await complete(email, token, { password: 'x'.repeat(14) })).statusCode).toBe(400);
    expect(await accounts()).toBe('0');

    await sql.query('UPDATE pending_registrations SET verification_expires_at = $1 WHERE email = $2',
      [new Date(clock.getTime() - 1000), email]);
    expect((await complete(email, token)).statusCode).toBe(400);
    expect(await accounts()).toBe('0');
  });

  it('mã sai không tạo tài khoản; sai 5 lần thì huỷ bản chờ', async () => {
    const email = 'learner.one@gmail.com';
    await register(email);
    const code = codeFrom();

    for (let attempt = 1; attempt <= 5; attempt += 1) {
      expect((await verify(email, '000000')).statusCode).toBe(400);
    }
    expect((await verify(email, code)).statusCode).toBe(400);
    expect(await accounts()).toBe('0');
    const pending = await sql.query('SELECT count(*) FROM pending_registrations');
    expect(pending.rows[0]!.count).toBe('0');
  });

  it('mã hết hạn không xác minh được', async () => {
    const email = 'learner.one@gmail.com';
    await register(email);
    const code = codeFrom();
    await sql.query('UPDATE pending_registrations SET code_expires_at = $1 WHERE email = $2',
      [new Date(clock.getTime() - 1000), email]);

    expect((await verify(email, code)).statusCode).toBe(400);
    expect(await accounts()).toBe('0');
  });

  it('gửi lại chờ 60 giây và tối đa 3 lần/giờ; mã cũ hết hiệu lực', async () => {
    const email = 'learner.one@gmail.com';
    await register(email);
    const first = codeFrom();

    expect((await resend(email)).statusCode).toBe(429);
    clock = new Date(clock.getTime() + 61_000);
    expect((await resend(email)).statusCode).toBe(202);
    const second = codeFrom();
    expect(second).not.toBe(first);
    expect((await verify(email, first)).statusCode).toBe(400);

    clock = new Date(clock.getTime() + 61_000);
    expect((await resend(email)).statusCode).toBe(202);
    const third = codeFrom();
    const refreshed = await sql.query<{ updated_at: Date }>(
      'SELECT updated_at FROM pending_registrations WHERE email = $1', [email]);
    expect(refreshed.rows[0]!.updated_at.getTime()).toBe(clock.getTime());
    clock = new Date(clock.getTime() + 61_000);
    expect((await resend(email)).statusCode).toBe(429);
    expect((await tokenFor(email, third)).length).toBe(64);
  });

  it('đăng ký lặp khi đang chờ cấp mã mới và không tạo mật khẩu', async () => {
    const email = 'learner.one@gmail.com';
    await register(email);
    const first = codeFrom();

    expect((await register(email)).statusCode).toBe(429);
    clock = new Date(clock.getTime() + 61_000);
    expect((await register(email)).statusCode).toBe(202);
    expect(provider.messages).toHaveLength(2);
    expect((await verify(email, first)).statusCode).toBe(400);
    expect(await accounts()).toBe('0');
  });

  it('đăng ký lặp khi đã xác minh không phá token đang chờ đặt mật khẩu', async () => {
    const email = 'learner.one@gmail.com';
    await register(email);
    const token = await tokenFor(email);
    provider.messages.length = 0;

    clock = new Date(clock.getTime() + 61_000);
    expect((await register(email)).statusCode).toBe(202);
    expect(provider.messages).toHaveLength(0);
    expect((await complete(email, token)).statusCode).toBe(200);
  });

  it('gửi lại khi đã xác minh cấp mã mới và huỷ token cũ để phục hồi', async () => {
    const email = 'learner.one@gmail.com';
    await register(email);
    const oldToken = await tokenFor(email);
    provider.messages.length = 0;

    clock = new Date(clock.getTime() + 61_000);
    expect((await resend(email)).statusCode).toBe(202);
    expect(provider.messages).toHaveLength(1);
    expect((await complete(email, oldToken)).statusCode).toBe(400);

    const newToken = await tokenFor(email, codeFrom());
    expect((await complete(email, newToken)).statusCode).toBe(200);
  });

  it('chặn theo IP khi vượt ngưỡng', async () => {
    const statuses: number[] = [];
    for (let index = 0; index < 6; index += 1) {
      statuses.push((await register(`learner.${index}@gmail.com`)).statusCode);
    }

    expect(statuses.slice(0, 5)).toEqual([202, 202, 202, 202, 202]);
    const blocked = await register('learner.blocked@gmail.com');
    expect(blocked.statusCode).toBe(429);
    expect(blocked.headers['retry-after']).toBeDefined();
  });

  it('không tạo tài khoản trùng nếu email vừa được gán cho tài khoản khác', async () => {
    const email = 'learner.one@gmail.com';
    await register(email);
    const token = await tokenFor(email);
    const createdUser = await sql.query<{ id: string }>('INSERT INTO users DEFAULT VALUES RETURNING id');
    await sql.query(
      'INSERT INTO user_accounts (user_id, username, password_hash, email) VALUES ($1, $2, $3, $4)',
      [createdUser.rows[0]!.id, 'legacy_owner', 'fake-hash', email],
    );

    expect((await complete(email, token)).statusCode).toBe(400);
    expect(await accounts()).toBe('1');
  });

  it('dọn bản chờ và bộ đếm cũ hơn 24 giờ, không đụng bản đang dùng', async () => {
    const old = new Date(start.getTime() - 48 * 60 * 60 * 1000);
    await sql.query(
      'INSERT INTO registration_throttles (email, window_started_at, send_count, last_sent_at) VALUES ($1, $2, 1, $2)',
      ['cu@gmail.com', old],
    );
    await sql.query(
      `INSERT INTO pending_registrations (email, code_hash, code_expires_at, updated_at)
       VALUES ($1, 'hash', $2, $2)`,
      ['cu@gmail.com', old],
    );

    await register('learner.moi@gmail.com');

    expect((await sql.query("SELECT count(*) FROM pending_registrations WHERE email = 'cu@gmail.com'")).rows[0]!.count).toBe('0');
    expect((await sql.query("SELECT count(*) FROM registration_throttles WHERE email = 'cu@gmail.com'")).rows[0]!.count).toBe('0');
    expect((await sql.query('SELECT count(*) FROM pending_registrations')).rows[0]!.count).toBe('1');
  });

  it('không ghi email, mật khẩu, mã hay token vào log', async () => {
    const lines: string[] = [];
    const stream = new Writable({
      write(chunk, _encoding, done) { lines.push(String(chunk)); done(); },
    });
    const client = await openDatabase(isolated.href);
    const logged = buildApp({ logger: { level: 'info', stream } }, client, authConfig({ APP_ORIGIN: origin }), {
      emailProvider: provider,
      now: () => clock,
    });
    await logged.ready();
    try {
      const email = 'learner.log@gmail.com';
      await logged.inject({ method: 'POST', url: '/auth/register', headers, payload: { email } });
      const code = codeFrom();
      const verified = await logged.inject({
        method: 'POST', url: '/auth/register/verify', headers, payload: { email, code },
      });
      const token = verificationResponseSchema.parse(verified.json()).verificationToken;
      await logged.inject({
        method: 'POST', url: '/auth/register/complete', headers,
        payload: { email, verificationToken: token, password, consent: true },
      });
      expect(lines.join('')).not.toContain(email);
      expect(lines.join('')).not.toContain(password);
      expect(lines.join('')).not.toContain(code);
      expect(lines.join('')).not.toContain(token);
    } finally {
      await logged.close();
    }
  });
});
