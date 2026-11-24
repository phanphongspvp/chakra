import { randomBytes, randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  conversationPageSchema, conversationSchema, conversationSummarySchema, topicIds,
} from '@companion/shared';
import { buildApp } from '../app.js';
import { authConfig } from '../auth/config.js';
import { provisionAccount } from '../auth/accounts.js';
import { tokenHash } from '../auth/service.js';
import { databaseUrl, openDatabase, type Database } from '../db/database.js';
import { createAdminPool, migratePrisma } from '../test-database.js';
import { llmConfig } from './llm.js';
import { fakeConversationProvider } from './provider.js';

const base = new URL(databaseUrl(process.env.TEST_DATABASE_URL));
if (!base.pathname.endsWith('_test')) throw new Error('TEST_DATABASE_URL phải có hậu tố _test.');
const name = `chakra_duration_test_${randomUUID().replaceAll('-', '')}`;
const isolated = new URL(base);
isolated.pathname = `/${name}`;
const origin = 'http://localhost:5173';

describe('thời lượng buổi học trên PostgreSQL thật', () => {
  let admin: Pool;
  let sql: Pool;
  let database: Database;
  let app: ReturnType<typeof buildApp>;
  let created = false;
  let cookieA: string;
  let cookieB: string;
  const headers = (cookie = cookieA) => ({ origin, 'content-type': 'application/json', cookie });
  const create = async (payload: object, cookie = cookieA) => app.inject({
    method: 'POST', url: '/conversations', headers: headers(cookie), payload,
  });
  const read = async (id: string, cookie = cookieA) => {
    const response = await app.inject({ url: `/conversations/${id}`, headers: headers(cookie) });
    expect(response.statusCode).toBe(200);
    return conversationSchema.parse(response.json());
  };
  const list = async (cookie = cookieA) => {
    const response = await app.inject({ url: '/conversations', headers: headers(cookie) });
    expect(response.statusCode).toBe(200);
    return conversationPageSchema.parse(response.json());
  };
  const openApp = async () => {
    app = buildApp({ logger: false },
    await openDatabase(isolated.href), authConfig({ APP_ORIGIN: origin }),
    { llm: { provider: fakeConversationProvider, config: llmConfig({}) } });
    await app.ready();
  };

  beforeAll(async () => {
    admin = createAdminPool(base.href);
    await admin.query(`CREATE DATABASE "${name}"`);
    created = true;
    migratePrisma(isolated.href);
    database = await openDatabase(isolated.href);
    sql = createAdminPool(isolated.href);
    const cookies: string[] = [];
    for (const username of ['duration_user_a', 'duration_user_b']) {
      const userId = await provisionAccount(database, username, 'fake-duration-testing-password-123');
      const token = randomBytes(32).toString('hex');
      await sql.query("INSERT INTO auth_sessions (token_hash, user_id, expires_at) VALUES ($1, $2, CURRENT_TIMESTAMP + interval '1 hour')", [tokenHash(token), userId]);
      cookies.push(`chakra-session=${token}`);
    }
    [cookieA, cookieB] = cookies as [string, string];
  }, 15000);
  beforeEach(async () => {
    await sql.query('DELETE FROM conversation_notes');
    await sql.query('DELETE FROM conversation_feedback');
    await sql.query('DELETE FROM conversations');
    await openApp();
  });
  afterEach(async () => { await app?.close(); });
  afterAll(async () => {
    await database?.$disconnect();
    await sql?.end();
    try { if (created) await admin.query(`DROP DATABASE "${name}" WITH (FORCE)`); }
    finally { await admin?.end(); }
  });

  it('tạo buổi với 10 phút, mặc định 5 phút và từ chối thời lượng khác', async () => {
    const response = await create({ topicId: topicIds[0], durationMinutes: 10 });
    expect(response.statusCode).toBe(201);
    const summary = conversationSummarySchema.parse(response.json());
    expect(summary.durationMinutes).toBe(10);
    expect((await read(summary.id)).durationMinutes).toBe(10);

    // Buổi quay lại nhẹ sau thời gian nghỉ dùng 2 phút (CHAKRA-121).
    const comeback = await create({ topicId: topicIds[1], durationMinutes: 2 });
    expect(comeback.statusCode).toBe(201);
    const comebackSummary = conversationSummarySchema.parse(comeback.json());
    expect(comebackSummary.durationMinutes).toBe(2);
    expect((await read(comebackSummary.id)).durationMinutes).toBe(2);

    const defaulted = await create({ topicId: topicIds[1] });
    expect(defaulted.statusCode).toBe(201);
    expect(conversationSummarySchema.parse(defaulted.json()).durationMinutes).toBe(5);

    expect((await create({ topicId: topicIds[0], durationMinutes: 7 })).statusCode).toBe(400);
    expect((await create({ topicId: topicIds[0], durationMinutes: '10' })).statusCode).toBe(400);
  });

  it('danh sách trả thời lượng của từng buổi', async () => {
    const five = conversationSummarySchema.parse((await create({ topicId: topicIds[0], durationMinutes: 5 })).json());
    const fifteen = conversationSummarySchema.parse((await create({ topicId: topicIds[1], durationMinutes: 15 })).json());
    // Buổi quay lại 2 phút vẫn là buổi bình thường và hiện trong Lịch sử.
    const comeback = conversationSummarySchema.parse((await create({ topicId: topicIds[0], durationMinutes: 2 })).json());
    const page = await list();
    const byId = new Map(page.items.map((item) => [item.id, item.durationMinutes]));
    expect(byId.get(five.id)).toBe(5);
    expect(byId.get(fifteen.id)).toBe(15);
    expect(byId.get(comeback.id)).toBe(2);
  });

  it('buổi cũ không có thời lượng vẫn đọc và hiện 5 phút', async () => {
    const inserted = await sql.query(
      "INSERT INTO conversations (user_id, topic, topic_title, level) SELECT user_id, NULL, NULL, 'A1' FROM user_accounts WHERE username = 'duration_user_a' RETURNING id",
    );
    const id = inserted.rows[0].id as string;
    expect((await read(id)).durationMinutes).toBe(5);
    expect((await list()).items.find((item) => item.id === id)?.durationMinutes).toBe(5);
  });

  it('người dùng khác không đọc được thời lượng buổi của chủ sở hữu', async () => {
    const id = conversationSummarySchema.parse((await create({ topicId: topicIds[0], durationMinutes: 15 })).json()).id;
    const other = await app.inject({ url: `/conversations/${id}`, headers: headers(cookieB) });
    expect(other.statusCode).toBe(404);
    expect(other.json()).not.toHaveProperty('durationMinutes');
    expect((await list(cookieB)).items.some((item) => item.id === id)).toBe(false);
  });
});
