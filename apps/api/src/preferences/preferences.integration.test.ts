import { randomBytes, randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { userPreferencesSchema } from '@companion/shared';
import { buildApp } from '../app.js';
import { authConfig } from '../auth/config.js';
import { provisionAccount } from '../auth/accounts.js';
import { tokenHash } from '../auth/service.js';
import { databaseUrl, openDatabase, type Database } from '../db/database.js';
import { createAdminPool, migratePrisma } from '../test-database.js';

const base = new URL(databaseUrl(process.env.TEST_DATABASE_URL));
if (!base.pathname.endsWith('_test')) throw new Error('TEST_DATABASE_URL phải có hậu tố _test.');
const name = `chakra_preferences_test_${randomUUID().replaceAll('-', '')}`;
const isolated = new URL(base);
isolated.pathname = `/${name}`;
const origin = 'http://localhost:5173';

describe('tùy chọn người dùng trên PostgreSQL thật', () => {
  let admin: Pool;
  let sql: Pool;
  let database: Database;
  let app: ReturnType<typeof buildApp>;
  let created = false;
  let cookieA: string;
  let cookieB: string;
  const headers = (cookie = cookieA) => ({ origin, 'content-type': 'application/json', cookie });

  beforeAll(async () => {
    admin = createAdminPool(base.href);
    await admin.query(`CREATE DATABASE "${name}"`);
    created = true;
    migratePrisma(isolated.href);
    database = await openDatabase(isolated.href);
    sql = createAdminPool(isolated.href);
    const cookies: string[] = [];
    for (const username of ['preferences_user_a', 'preferences_user_b']) {
      const userId = await provisionAccount(database, username, 'fake-preferences-testing-password-123');
      const token = randomBytes(32).toString('hex');
      await sql.query("INSERT INTO auth_sessions (token_hash, user_id, expires_at) VALUES ($1, $2, CURRENT_TIMESTAMP + interval '1 hour')", [tokenHash(token), userId]);
      cookies.push(`chakra-session=${token}`);
    }
    [cookieA, cookieB] = cookies as [string, string];
  }, 20000);
  beforeEach(async () => {
    await sql.query('UPDATE users SET auto_difficulty = true');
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
    const response = await app.inject({ url: '/preferences', headers: headers(cookie) });
    expect(response.statusCode).toBe(200);
    return userPreferencesSchema.parse(response.json());
  };
  const patch = (payload: object, options: { cookie?: string; origin?: string; contentType?: string } = {}) => app.inject({
    method: 'PATCH', url: '/preferences',
    headers: {
      origin: options.origin ?? origin,
      ...(options.contentType === undefined ? { 'content-type': 'application/json' } : { 'content-type': options.contentType }),
      cookie: options.cookie ?? cookieA,
    },
    payload,
  });

  it('mặc định bật tự điều chỉnh độ khó', async () => {
    expect(await read()).toEqual({ autoDifficulty: true });
    expect(await read(cookieB)).toEqual({ autoDifficulty: true });
  });

  it('tắt rồi bật lại được và chỉ đổi của đúng người dùng', async () => {
    const off = await patch({ autoDifficulty: false });
    expect(off.statusCode).toBe(200);
    expect(userPreferencesSchema.parse(off.json())).toEqual({ autoDifficulty: false });
    expect(await read()).toEqual({ autoDifficulty: false });
    expect(await read(cookieB)).toEqual({ autoDifficulty: true });
    const me = await app.inject({ url: '/auth/me', headers: headers() });
    expect(me.statusCode).toBe(200);
    expect(me.json()).toMatchObject({ user: { autoDifficulty: false } });

    expect((await patch({ autoDifficulty: true }, { cookie: cookieB })).statusCode).toBe(200);
    expect(await read(cookieB)).toEqual({ autoDifficulty: true });
    expect(await read()).toEqual({ autoDifficulty: false });
  });

  it('từ chối dữ liệu sai, sai origin, thiếu content-type và thiếu phiên', async () => {
    expect((await patch({ autoDifficulty: 'yes' })).statusCode).toBe(400);
    expect((await patch({ autoDifficulty: true, userId: randomUUID() })).statusCode).toBe(400);
    expect((await patch({})).statusCode).toBe(400);
    expect((await patch({ autoDifficulty: false }, { origin: 'https://attacker.example' })).statusCode).toBe(403);
    expect((await patch({ autoDifficulty: false }, { contentType: 'text/plain' })).statusCode).toBe(403);
    expect((await app.inject({ url: '/preferences', headers: { origin } })).statusCode).toBe(401);
    expect(await read()).toEqual({ autoDifficulty: true });
  });
});
