import { randomBytes, randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { conversationPageSchema, conversationSchema, conversationSummarySchema, sendTurnResponseSchema, topicIds } from '@companion/shared';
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
const name = `chakra_topic_test_${randomUUID().replaceAll('-', '')}`;
const isolated = new URL(base);
isolated.pathname = `/${name}`;
const origin = 'http://localhost:5173';

describe('đổi chủ đề trong buổi luyện trên PostgreSQL thật', () => {
  let admin: Pool;
  let sql: Pool;
  let database: Database;
  let app: ReturnType<typeof buildApp>;
  let created = false;
  let cookieA: string;
  let cookieB: string;
  const reply = vi.fn(fakeConversationProvider.reply);
  const translate = vi.fn(fakeConversationProvider.translate);
  const headers = (cookie = cookieA) => ({ origin, 'content-type': 'application/json', cookie });
  const create = async (payload: object = { topicId: topicIds[0] }, cookie = cookieA) => {
    const response = await app.inject({ method: 'POST', url: '/conversations', headers: headers(cookie), payload });
    expect(response.statusCode).toBe(201);
    return conversationSummarySchema.parse(response.json());
  };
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
  const patch = (id: string, payload: object, options: { cookie?: string; origin?: string } = {}) => app.inject({
    method: 'PATCH', url: `/conversations/${id}/topic`,
    headers: { origin: options.origin ?? origin, 'content-type': 'application/json', cookie: options.cookie ?? cookieA },
    payload,
  });
  const setTopic = async (id: string, topicId: string) => {
    const response = await patch(id, { topicId });
    expect(response.statusCode).toBe(200);
    return conversationSummarySchema.parse(response.json());
  };
  const saveNote = async (id: string, content: string) => {
    const response = await app.inject({
      method: 'PUT', url: `/conversations/${id}/note`, headers: headers(), payload: { content },
    });
    expect(response.statusCode).toBe(200);
  };
  const send = async (id: string, input: string, turnId = randomUUID()) => {
    const response = await app.inject({
      method: 'POST', url: `/conversations/${id}/turns`, headers: headers(), payload: { turnId, input },
    });
    expect(response.statusCode).toBe(200);
    const turn = sendTurnResponseSchema.parse(response.json());
    if (turn.status !== 'replied') throw new Error(`Lượt phải có câu trả lời, nhận ${turn.status}.`);
    return turn;
  };
  const count = async (table: string) => {
    const result = await sql.query(`SELECT count(*)::int AS total FROM ${table}`);
    return result.rows[0].total as number;
  };
  const openApp = async () => {
    app = buildApp({ logger: false },
    await openDatabase(isolated.href), authConfig({ APP_ORIGIN: origin }),
    { llm: { provider: { reply, translate }, config: llmConfig({}) } });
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
    for (const username of ['topic_user_a', 'topic_user_b']) {
      const userId = await provisionAccount(database, username, 'fake-topic-testing-password-123');
      const token = randomBytes(32).toString('hex');
      await sql.query("INSERT INTO auth_sessions (token_hash, user_id, expires_at) VALUES ($1, $2, CURRENT_TIMESTAMP + interval '1 hour')", [tokenHash(token), userId]);
      cookies.push(`chakra-session=${token}`);
    }
    [cookieA, cookieB] = cookies as [string, string];
  }, 20000);
  beforeEach(async () => {
    await sql.query('DELETE FROM conversations');
    await sql.query('DELETE FROM llm_usage');
    reply.mockReset().mockImplementation(fakeConversationProvider.reply);
    translate.mockReset().mockImplementation(fakeConversationProvider.translate);
    await openApp();
  });
  afterEach(async () => { await app?.close(); });
  afterAll(async () => {
    await database?.$disconnect();
    await sql?.end();
    try { if (created) await admin.query(`DROP DATABASE "${name}" WITH (FORCE)`); }
    finally { await admin?.end(); }
  });

  it('đổi chủ đề trong buổi, giữ lượt và ghi chú, gọi lặp vẫn giữ kết quả', async () => {
    const summary = await create({ topicId: 'morning-routines' });
    expect(summary).toMatchObject({ topic: 'morning-routines', topicTitle: 'Morning routines' });
    const first = await send(summary.id, 'Hello');
    await saveNote(summary.id, 'Ghi chú học tập của tôi');
    const before = await read(summary.id);
    const callsBefore = reply.mock.calls.length;
    const usageBefore = await count('llm_usage');

    expect(await setTopic(summary.id, 'food-and-drinks'))
      .toMatchObject({ id: summary.id, topic: 'food-and-drinks', topicTitle: 'Food and drinks' });
    expect((await read(summary.id))).toMatchObject({ topic: 'food-and-drinks', topicTitle: 'Food and drinks' });
    expect((await list()).items.find((item) => item.id === summary.id))
      .toMatchObject({ topic: 'food-and-drinks', topicTitle: 'Food and drinks' });

    const after = await read(summary.id);
    expect(after.turns).toEqual(before.turns);
    expect(after.turns[0]?.answer).toBe(first.answer);
    expect(after.note?.content).toBe('Ghi chú học tập của tôi');
    expect(reply).toHaveBeenCalledTimes(callsBefore);
    expect(await count('llm_usage')).toBe(usageBefore);
    expect(await count('tts_usage')).toBe(0);
    expect(await count('stt_usage')).toBe(0);

    // Gọi lặp cùng chủ đề là idempotent và vẫn trả chủ đề hiện tại.
    expect((await setTopic(summary.id, 'food-and-drinks')).topic).toBe('food-and-drinks');
    expect((await setTopic(summary.id, 'travel-plans')).topicTitle).toBe('Travel plans');
    expect((await read(summary.id)).topic).toBe('travel-plans');
  });

  it('lượt AI kế tiếp dùng chủ đề mới, không gọi thêm LLM khi chỉ đổi chủ đề', async () => {
    const id = (await create({ topicId: 'morning-routines' })).id;
    await send(id, 'Hello');
    expect(reply.mock.calls[0]![2]).toContain('Morning routines');
    const callsBefore = reply.mock.calls.length;

    await setTopic(id, 'travel-plans');
    expect(reply).toHaveBeenCalledTimes(callsBefore);

    await send(id, 'I want to travel next month.');
    const prompt = reply.mock.calls.at(-1)![2] as string;
    expect(prompt).toContain('Travel plans');
    expect(prompt).not.toContain('Morning routines');
    expect((await read(id)).turns).toHaveLength(2);
  });

  it('buổi cũ không có chủ đề vẫn đổi được sang chủ đề tĩnh', async () => {
    const inserted = await sql.query(
      "INSERT INTO conversations (user_id, topic, topic_title, level) SELECT user_id, NULL, NULL, 'A1' FROM user_accounts WHERE username = 'topic_user_a' RETURNING id",
    );
    const id = inserted.rows[0].id as string;
    expect((await read(id))).toMatchObject({ topic: null, topicTitle: null });
    expect(await setTopic(id, 'hobbies')).toMatchObject({ topic: 'hobbies', topicTitle: 'Free-time hobbies' });
    expect((await read(id)).topicTitle).toBe('Free-time hobbies');
  });

  it('từ chối chủ đề lạ, thiếu quyền, buổi đã kết thúc và buổi không tồn tại', async () => {
    const id = (await create()).id;
    expect((await patch(id, { topicId: 'not-a-topic' })).statusCode).toBe(400);
    expect((await patch(id, {})).statusCode).toBe(400);
    expect((await patch(id, { topicId: 'hobbies', userId: randomUUID() })).statusCode).toBe(400);
    expect((await patch('invalid', { topicId: 'hobbies' })).statusCode).toBe(400);
    expect((await patch(randomUUID(), { topicId: 'hobbies' })).statusCode).toBe(404);
    expect((await patch(id, { topicId: 'hobbies' }, { origin: 'https://attacker.example' })).statusCode).toBe(403);
    expect((await patch(id, { topicId: 'hobbies' }, { cookie: cookieB })).statusCode).toBe(404);
    expect((await app.inject({
      method: 'PATCH', url: `/conversations/${id}/topic`,
      headers: { origin, 'content-type': 'application/json' }, payload: { topicId: 'hobbies' },
    })).statusCode).toBe(401);

    await sql.query('UPDATE conversations SET ended_at = CURRENT_TIMESTAMP WHERE id = $1', [id]);
    expect((await patch(id, { topicId: 'hobbies' })).statusCode).toBe(409);
    expect((await read(id)).topic).toBe('morning-routines');
  });
});
