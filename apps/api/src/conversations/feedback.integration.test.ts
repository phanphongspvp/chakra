import { randomBytes, randomUUID } from 'node:crypto';
import { Writable } from 'node:stream';
import type { Pool } from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { conversationEndResponseSchema, conversationPageSchema, conversationSchema, conversationSummarySchema, topicIds } from '@companion/shared';
import { buildApp } from '../app.js';
import { authConfig } from '../auth/config.js';
import { provisionAccount } from '../auth/accounts.js';
import { tokenHash } from '../auth/service.js';
import { databaseUrl, openDatabase, type Database } from '../db/database.js';
import { createAdminPool, migratePrisma } from '../test-database.js';
import { llmConfig } from './llm.js';
import { fakeConversationProvider, ProviderError } from './provider.js';

const base = new URL(databaseUrl(process.env.TEST_DATABASE_URL));
if (!base.pathname.endsWith('_test')) throw new Error('TEST_DATABASE_URL phải có hậu tố _test.');
const name = `chakra_feedback_test_${randomUUID().replaceAll('-', '')}`;
const isolated = new URL(base);
isolated.pathname = `/${name}`;
const origin = 'http://localhost:5173';
const feedbackContent = {
  priority: 'Dùng thì quá khứ cho hành động đã xong',
  explanation: 'Hành động đã xảy ra nên động từ cần ở thì quá khứ.',
  example: 'I went to school yesterday.',
};

describe('kết thúc buổi và góp ý trên PostgreSQL thật', () => {
  let admin: Pool;
  let sql: Pool;
  let database: Database;
  let app: ReturnType<typeof buildApp>;
  let created = false;
  let cookieA: string;
  let cookieB: string;
  let logs = '';
  let mode: 'done' | 'reject' | 'timeout' | 'invalid' = 'done';
  const reply = vi.fn(async (messages: Parameters<typeof fakeConversationProvider.reply>[0], signal: AbortSignal, systemPrompt: string) => {
    if (systemPrompt.includes('English writing coach')) {
      if (mode === 'reject') throw new ProviderError('rejected', 400);
      if (mode === 'invalid') return { text: 'not json', tokens: 12 };
      if (mode === 'timeout') return new Promise<never>((_resolve, reject) => {
        setTimeout(() => reject(new Error('timeout')), 2000);
      });
      return { text: JSON.stringify(feedbackContent), tokens: 50 };
    }
    return fakeConversationProvider.reply(messages, signal, systemPrompt);
  });
  const headers = (cookie = cookieA) => ({ origin, 'content-type': 'application/json', cookie });
  const create = async () => {
    const response = await app.inject({ method: 'POST', url: '/conversations', headers: headers(), payload: { topicId: topicIds[0] } });
    expect(response.statusCode).toBe(201);
    return conversationSummarySchema.parse(response.json()).id;
  };
  const send = (id: string, input = 'Hello!', cookie = cookieA) => app.inject({
    method: 'POST', url: `/conversations/${id}/turns`, headers: headers(cookie), payload: { turnId: randomUUID(), input },
  });
  const end = (id: string, cookie = cookieA) => app.inject({
    method: 'POST', url: `/conversations/${id}/end`, headers: headers(cookie), payload: {},
  });
  const retry = (id: string, cookie = cookieA) => app.inject({
    method: 'POST', url: `/conversations/${id}/feedback/retry`, headers: headers(cookie), payload: {},
  });
  const read = async (id: string, cookie = cookieA) => {
    const response = await app.inject({ url: `/conversations/${id}`, headers: headers(cookie) });
    expect(response.statusCode).toBe(200);
    return conversationSchema.parse(response.json());
  };
  const openApp = async (overrides: Partial<ReturnType<typeof llmConfig>> = {}) => {
    const stream = new Writable({ write(chunk, _encoding, done) { logs += chunk.toString(); done(); } });
    app = buildApp({ logger: { stream, serializers: { req: (request) => ({ method: request.method }) },
      redact: ['req.headers.cookie', 'req.headers.authorization', 'res.headers["set-cookie"]'] } },
    await openDatabase(isolated.href), authConfig({ APP_ORIGIN: origin }),
    { llm: { provider: { reply, translate: fakeConversationProvider.translate }, config: { ...llmConfig({}), timeoutMs: 300, ...overrides } } });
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
    for (const username of ['feedback_user_a', 'feedback_user_b']) {
      const userId = await provisionAccount(database, username, 'fake-feedback-testing-password-123');
      const token = randomBytes(32).toString('hex');
      await sql.query("INSERT INTO auth_sessions (token_hash, user_id, expires_at) VALUES ($1, $2, CURRENT_TIMESTAMP + interval '1 hour')", [tokenHash(token), userId]);
      cookies.push(`chakra-session=${token}`);
    }
    [cookieA, cookieB] = cookies as [string, string];
  }, 15000);
  beforeEach(async () => {
    await sql.query('DELETE FROM session_locks');
    await sql.query('DELETE FROM conversation_feedback');
    await sql.query('DELETE FROM conversations');
    await sql.query('DELETE FROM llm_usage');
    logs = '';
    mode = 'done';
    reply.mockClear();
    await openApp();
  });
  afterEach(async () => { await app?.close(); });
  afterAll(async () => {
    await database?.$disconnect();
    await sql?.end();
    try { if (created) await admin.query(`DROP DATABASE "${name}" WITH (FORCE)`); }
    finally { await admin?.end(); }
  });

  it('kết thúc tạo đúng một góp ý, gọi lại không gọi LLM và mở lại sau khi khởi động', async () => {
    const id = await create();
    expect((await send(id, 'I go to school yesterday.')).statusCode).toBe(200);
    const first = await end(id);
    expect(first.statusCode).toBe(200);
    const result = conversationEndResponseSchema.parse(first.json());
    expect(result.id).toBe(id);
    expect(result.feedback.status).toBe('done');
    expect(result.feedback.priority).toBe(feedbackContent.priority);
    expect(result.feedback.retryable).toBe(false);
    expect(result.feedback.example).toBe(feedbackContent.example);
    expect(reply).toHaveBeenCalledTimes(2);

    const again = await end(id);
    expect(again.statusCode).toBe(200);
    expect(again.json()).toEqual(first.json());
    expect(reply).toHaveBeenCalledTimes(2);

    expect((await send(id, 'Another turn')).statusCode).toBe(409);
    expect((await read(id)).turns.map((turn) => turn.input)).toEqual(['I go to school yesterday.']);
    expect((await read(id)).feedback?.status).toBe('done');

    await app.close();
    await openApp();
    expect((await read(id)).feedback).toMatchObject({ status: 'done', priority: feedbackContent.priority });

    const listed = await app.inject({ url: '/conversations', headers: headers() });
    expect(conversationPageSchema.parse(listed.json()).items[0]?.endedAt).toBe(result.endedAt);
  });

  it('người B không kết thúc, thử lại hoặc đọc góp ý của A', async () => {
    const id = await create();
    await send(id, 'Hello!');
    expect((await end(id, cookieB)).statusCode).toBe(404);
    expect((await retry(id, cookieB)).statusCode).toBe(404);
    expect((await app.inject({ url: `/conversations/${id}`, headers: headers(cookieB) })).statusCode).toBe(404);
    // Chưa bị B kết thúc: A vẫn gửi được.
    expect((await send(id, 'I like music.')).statusCode).toBe(200);
    expect(reply).toHaveBeenCalledTimes(2);
  });

  it('LLM từ chối an toàn thì buổi vẫn kết thúc, bản chép lời còn và cho thử lại', async () => {
    const id = await create();
    await send(id, 'I go to school yesterday.');
    mode = 'reject';
    const failed = conversationEndResponseSchema.parse((await end(id)).json());
    expect(failed.feedback).toMatchObject({ status: 'failed', reason: 'provider', retryable: true });
    expect((await read(id)).turns).toHaveLength(1);
    expect((await read(id)).endedAt).toBe(failed.endedAt);

    mode = 'done';
    const retried = conversationEndResponseSchema.parse((await retry(id)).json());
    expect(retried.feedback.status).toBe('done');
    expect(retried.feedback.priority).toBe(feedbackContent.priority);
    expect(reply).toHaveBeenCalledTimes(3);
    const rows = await sql.query('SELECT count(*)::int AS count FROM conversation_feedback');
    expect(rows.rows[0].count).toBe(1);
  });

  it('timeout là unknown, không tự gọi lại và không cho thử lại', async () => {
    const id = await create();
    await send(id, 'I go to school yesterday.');
    mode = 'timeout';
    const unknown = conversationEndResponseSchema.parse((await end(id)).json());
    expect(unknown.feedback).toMatchObject({ status: 'unknown', reason: 'timeout', retryable: false });
    expect((await read(id)).turns).toHaveLength(1);
    expect((await retry(id)).statusCode).toBe(409);
    expect(reply).toHaveBeenCalledTimes(2);
    const repeated = conversationEndResponseSchema.parse((await end(id)).json());
    expect(repeated.feedback).toMatchObject({ status: 'unknown', reason: 'timeout' });
    expect(reply).toHaveBeenCalledTimes(2);
  });

  it('JSON không dùng được là unknown, không cho thử lại', async () => {
    const id = await create();
    await send(id, 'I go to school yesterday.');
    mode = 'invalid';
    const unknown = conversationEndResponseSchema.parse((await end(id)).json());
    expect(unknown.feedback).toMatchObject({ status: 'unknown', reason: 'invalid', retryable: false });
    expect((await retry(id)).statusCode).toBe(409);
    expect(reply).toHaveBeenCalledTimes(2);
  });

  it('hết hạn mức vẫn kết thúc buổi, báo lỗi an toàn và không gọi LLM', async () => {
    await app.close();
    await openApp({ userDailyRequests: 1 });
    const id = await create();
    await send(id, 'Hello!');
    const failed = conversationEndResponseSchema.parse((await end(id)).json());
    expect(failed.feedback).toMatchObject({ status: 'failed', reason: 'quota', retryable: true });
    expect((await read(id)).turns).toHaveLength(1);
    expect(reply).toHaveBeenCalledTimes(1);
    const retried = conversationEndResponseSchema.parse((await retry(id)).json());
    expect(retried.feedback).toMatchObject({ status: 'failed', reason: 'quota', retryable: true });
    expect(reply).toHaveBeenCalledTimes(1);
  });

  it('buổi chưa có lượt trả lời vẫn kết thúc nhưng không gọi LLM', async () => {
    const id = await create();
    const result = conversationEndResponseSchema.parse((await end(id)).json());
    expect(result.feedback).toMatchObject({ status: 'failed', reason: 'empty', retryable: false });
    expect(reply).not.toHaveBeenCalled();
  });

  it('kết thúc đồng thời chỉ tạo một góp ý', async () => {
    const id = await create();
    await send(id, 'Hello!');
    const results = await Promise.all([end(id), end(id), end(id)]);
    expect(results.map((response) => response.statusCode)).toEqual([200, 200, 200]);
    expect(new Set(results.map((response) => response.json().feedback.priority)).size).toBe(1);
    expect(reply).toHaveBeenCalledTimes(2);
  });

  it('không ghi bản chép lời, nội dung góp ý hay cookie vào log', async () => {
    const id = await create();
    await send(id, 'private learner sentence');
    mode = 'done';
    await end(id);
    expect(logs).not.toContain('private learner sentence');
    expect(logs).not.toContain(feedbackContent.priority);
    expect(logs).not.toContain(feedbackContent.explanation);
    expect(logs).not.toContain(feedbackContent.example);
    expect(logs).not.toContain('chakra-session=');
  });

  it('kiểm tra CSRF, body rỗng và mã buổi trước khi kết thúc', async () => {
    const id = await create();
    expect((await app.inject({ method: 'POST', url: `/conversations/${id}/end`, headers: { cookie: cookieA, origin: 'https://attacker.example', 'content-type': 'application/json' }, payload: {} })).statusCode).toBe(403);
    expect((await app.inject({ method: 'POST', url: `/conversations/${id}/end`, headers: headers(), payload: { extra: true } })).statusCode).toBe(400);
    expect((await app.inject({ method: 'POST', url: '/conversations/invalid/end', headers: headers(), payload: {} })).statusCode).toBe(400);
    expect(reply).not.toHaveBeenCalled();
  });
});
