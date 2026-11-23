import { randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import type { Pool } from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { sessionResponseSchema } from '@companion/shared';
import { buildApp } from '../app.js';
import { databaseUrl, openDatabase, type Database } from '../db/database.js';
import { createAdminPool, migratePrisma } from '../test-database.js';
import { createUser } from '../db/users.js';
import { authConfig } from './config.js';
import { provisionAccount, setAccountEmail } from './accounts.js';
import { tokenHash } from './service.js';
import { verifyPassword } from './password.js';

const base = new URL(databaseUrl(process.env.TEST_DATABASE_URL));
if (!base.pathname.endsWith('_test')) throw new Error('TEST_DATABASE_URL phải có hậu tố _test.');
const name = `chakra_auth_test_${randomUUID().replaceAll('-', '')}`;
const isolated = new URL(base);
isolated.pathname = `/${name}`;
const origin = 'http://localhost:5173';
const password = 'fake-testing-password-only-123';
const headers = { origin, 'content-type': 'application/json' };

describe('đăng nhập và phân quyền trên PostgreSQL thật', () => {
  let admin: Pool;
  let sql: Pool;
  let database: Database;
  let app: ReturnType<typeof buildApp>;
  let userA: string;
  let userB: string;
  let created = false;

  function cli(action: string, username: string, existingId?: string) {
    return spawnSync(process.execPath,
      ['--import', 'tsx', 'src/auth/account-cli.ts', action, username, ...(existingId ? [existingId] : [])],
      { env: { ...process.env, DATABASE_URL: isolated.href }, input: action === 'create' ? password : '', encoding: 'utf8', timeout: 10000 });
  }
  const cookie = (response: { headers: Record<string, unknown> }) => String(response.headers['set-cookie']).split(';')[0]!;
  const login = (username = 'learner_a', value = password, oldCookie?: string) => app.inject({
    method: 'POST', url: '/auth/login', headers: { ...headers, ...(oldCookie ? { cookie: oldCookie } : {}) },
    payload: { identifier: username, password: value },
  });

  beforeAll(async () => {
    admin = createAdminPool(base.href);
    await admin.query(`CREATE DATABASE "${name}"`);
    created = true;
    migratePrisma(isolated.href);
    database = await openDatabase(isolated.href);
    sql = createAdminPool(isolated.href);
    userA = (await createUser(database)).id;
    expect(cli('create', 'learner_a', userA).status).toBe(0);
    expect(cli('create', 'learner_b').status).toBe(0);
    userB = (await sql.query<{ user_id: string }>("SELECT user_id FROM user_accounts WHERE username = 'learner_b'")).rows[0]!.user_id;
  }, 15000);

  beforeEach(async () => {
    app = buildApp({}, await openDatabase(isolated.href), authConfig({ APP_ORIGIN: origin }));
    await app.ready();
  });
  afterEach(async () => { await app?.close(); });
  afterAll(async () => {
    await database?.$disconnect();
    await sql?.end();
    try { if (created) await admin.query(`DROP DATABASE "${name}" WITH (FORCE)`); }
    finally { await admin?.end(); }
  });

  it('CORS cho phép web ở origin khác gửi cookie và header âm thanh', async () => {
    const preflight = await app.inject({
      method: 'OPTIONS',
      url: '/conversations/00000000-0000-4000-8000-000000000002/turns/00000000-0000-4000-8000-000000000003/audio',
      headers: {
        origin,
        'access-control-request-method': 'POST',
        'access-control-request-headers': 'content-type,x-audio-seconds',
      },
    });
    expect(preflight.statusCode).toBe(204);
    expect(preflight.headers['access-control-allow-origin']).toBe(origin);
    expect(preflight.headers['access-control-allow-credentials']).toBe('true');
    expect(String(preflight.headers['access-control-allow-headers']).toLowerCase()).toContain('x-audio-seconds');

    const foreign = await app.inject({
      method: 'OPTIONS',
      url: '/auth/login',
      headers: { origin: 'https://evil.example', 'access-control-request-method': 'POST' },
    });
    expect(foreign.headers['access-control-allow-origin']).not.toBe('https://evil.example');
  });

  it('CLI cấp tài khoản, chỉ lưu Argon2id và giữ UUID cũ', async () => {
    const row = (await sql.query<{ password_hash: string }>('SELECT password_hash FROM user_accounts WHERE user_id = $1', [userA])).rows[0]!;
    expect(row.password_hash).toMatch(/^\$argon2id\$/);
    expect(row.password_hash).not.toContain(password);
    expect(await verifyPassword(row.password_hash, password)).toBe(true);
    expect(await verifyPassword(row.password_hash, 'another-fake-password')).toBe(false);
    expect(cli('create', 'learner_a').status).toBe(1);
  });

  it('đăng nhập, giữ phiên khi tải lại, chỉ trả hồ sơ của mình và không cache', async () => {
    const response = await login();
    expect(response.statusCode).toBe(200);
    expect(response.headers['set-cookie']).toContain('HttpOnly');
    expect(response.headers['set-cookie']).toContain('SameSite=Strict');
    expect(response.headers['set-cookie']).not.toContain('Secure');
    const current = await app.inject({ url: '/auth/me', headers: { cookie: cookie(response) } });
    expect(current.statusCode).toBe(200);
    expect(current.headers['cache-control']).toBe('no-store');
    expect(sessionResponseSchema.parse(current.json()).user.id).toBe(userA);
    expect(current.body).not.toContain('password');
    expect(current.body).not.toContain('token');
    const raw = cookie(response).split('=')[1]!;
    expect((await sql.query('SELECT token_hash FROM auth_sessions WHERE token_hash = $1', [tokenHash(raw)])).rowCount).toBe(1);
    expect((await sql.query('SELECT token_hash FROM auth_sessions WHERE token_hash = $1', [raw])).rowCount).toBe(0);
  });

  it('A/B không đọc lẫn nhau khi sửa URL/query/header và không có API liệt kê hay ghi', async () => {
    const a = cookie(await login());
    const b = cookie(await login('learner_b'));
    for (const [authCookie, own, other] of [[a, userA, userB], [b, userB, userA]] as const) {
      const response = await app.inject({ url: `/auth/me?userId=${other}`, headers: { cookie: authCookie, 'x-user-id': other } });
      expect(response.json().user.id).toBe(own);
      expect(response.body).not.toContain(other);
      for (const url of ['/users', `/users/${other}`, `/auth/me/${other}`]) {
        expect((await app.inject({ url, headers: { cookie: authCookie } })).statusCode).toBe(404);
      }
      const unknown = await app.inject({ url: `/missing?password=${password}`, headers: { cookie: authCookie } });
      expect(unknown.statusCode).toBe(404);
      expect(unknown.body).not.toContain(password);
      expect((await app.inject({ method: 'PATCH', url: '/auth/me', headers: { ...headers, cookie: authCookie }, payload: { userId: other } })).statusCode).toBe(404);
    }
    expect((await app.inject({ method: 'POST', url: '/auth/login', headers, payload: { identifier: 'learner_a', password, userId: userB } })).statusCode).toBe(400);
  });

  it('thiếu phiên, giả mạo, hết hạn và phát lại sau logout đều trả 401', async () => {
    for (const authCookie of ['', 'chakra-session=forged']) {
      expect((await app.inject({ url: '/auth/me', headers: { cookie: authCookie } })).statusCode).toBe(401);
    }
    const expired = cookie(await login());
    await sql.query('UPDATE auth_sessions SET expires_at = CURRENT_TIMESTAMP - interval \'1 second\'');
    expect((await app.inject({ url: '/auth/me', headers: { cookie: expired } })).statusCode).toBe(401);
    const active = cookie(await login());
    expect((await app.inject({ method: 'POST', url: '/auth/logout', headers: { ...headers, cookie: active }, payload: {} })).statusCode).toBe(204);
    expect((await app.inject({ url: '/auth/me', headers: { cookie: active } })).statusCode).toBe(401);
    expect((await app.inject({ url: '/auth/me', headers: { 'x-user-id': userA } })).statusCode).toBe(401);
  });

  it('mỗi đăng nhập tạo token mới và thay phiên cũ trên trình duyệt', async () => {
    const first = cookie(await login('learner_a', password, `chakra-session=${'a'.repeat(64)}`));
    expect(first).not.toContain('a'.repeat(64));
    const second = cookie(await login('learner_a', password, first));
    expect(second).not.toBe(first);
    expect((await app.inject({ url: '/auth/me', headers: { cookie: first } })).statusCode).toBe(401);
    expect((await app.inject({ url: '/auth/me', headers: { cookie: second } })).statusCode).toBe(200);
  });

  it('vô hiệu hóa bằng CLI chặn ngay phiên cũ và không tiết lộ tài khoản tồn tại khi login', async () => {
    await provisionAccount(database, 'disabled_user', password);
    const active = cookie(await login('disabled_user'));
    expect(cli('disable', 'disabled_user').status).toBe(0);
    expect((await app.inject({ url: '/auth/me', headers: { cookie: active } })).statusCode).toBe(401);
    const disabled = await login('disabled_user');
    const missing = await login('unknown_user');
    const wrong = await login('learner_a', 'wrong-fake-password-123');
    expect([disabled.statusCode, missing.statusCode, wrong.statusCode]).toEqual([401, 401, 401]);
    expect(disabled.body).toBe(missing.body);
    expect(wrong.body).toBe(missing.body);
  });

  it('email nhắc học do CLI gán không dùng được để đăng nhập', async () => {
    await setAccountEmail(database, 'learner_a', 'learner.a@gmail.com');

    expect((await login('learner_a')).statusCode).toBe(200);
    expect((await login('learner.a@gmail.com')).statusCode).toBe(401);
  });

  it('giới hạn 5 lần đăng nhập mỗi phút/IP và không tin x-forwarded-for', async () => {
    for (let i = 0; i < 5; i++) expect((await login('unknown_user')).statusCode).toBe(401);
    const blocked = await app.inject({ method: 'POST', url: '/auth/login', headers: { ...headers, 'x-forwarded-for': '192.0.2.5' }, payload: { identifier: 'learner_a', password } });
    expect(blocked.statusCode).toBe(429);
    expect(blocked.headers['retry-after']).toBeDefined();
  });

  it('sau proxy tin cậy, giới hạn đăng nhập tính theo IP client thật', async () => {
    const proxied = buildApp({ trustProxy: '127.0.0.1' }, await openDatabase(isolated.href), authConfig({ APP_ORIGIN: origin }));
    try {
      const attempt = (ip: string) => proxied.inject({ method: 'POST', url: '/auth/login', remoteAddress: '127.0.0.1',
        headers: { ...headers, 'x-forwarded-for': ip }, payload: { identifier: 'unknown_user', password } });
      for (let i = 0; i < 5; i++) expect((await attempt('192.0.2.10')).statusCode).toBe(401);
      expect((await attempt('192.0.2.10')).statusCode).toBe(429);
      expect((await attempt('192.0.2.11')).statusCode).toBe(401);
    } finally { await proxied.close(); }
  });

  it('chặn CSRF cả login/logout; health là công khai', async () => {
    const active = cookie(await login());
    for (const endpoint of ['login', 'logout']) {
      for (const untrusted of [undefined, 'https://attacker.example']) {
        const response = await app.inject({ method: 'POST', url: `/auth/${endpoint}`,
          headers: { 'content-type': 'application/json', cookie: active, ...(untrusted ? { origin: untrusted } : {}) }, payload: {} });
        expect(response.statusCode).toBe(403);
      }
    }
    expect((await app.inject({ url: '/auth/me', headers: { cookie: active } })).statusCode).toBe(200);
    expect((await app.inject({ url: '/health' })).statusCode).toBe(200);
  });

  it('HTTPS production đặt cookie Host, Secure và HttpOnly', async () => {
    const secureApp = buildApp({}, await openDatabase(isolated.href), authConfig({ NODE_ENV: 'production', APP_ORIGIN: 'https://companion.example' }));
    try {
      const response = await secureApp.inject({ method: 'POST', url: '/auth/login', headers: { ...headers, origin: 'https://companion.example' }, payload: { identifier: 'learner_a', password } });
      expect(response.statusCode).toBe(200);
      expect(response.headers['set-cookie']).toContain('__Host-chakra-session=');
      expect(response.headers['set-cookie']).toContain('Secure');
      expect(response.headers['set-cookie']).toContain('HttpOnly');
      expect(response.headers['set-cookie']).not.toContain('Domain=');
    } finally { await secureApp.close(); }
  });
});
