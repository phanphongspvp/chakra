import { randomBytes, randomUUID } from 'node:crypto';
import { Writable } from 'node:stream';
import type { Pool } from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { conversationSchema, conversationSummarySchema, translationResponseSchema, topicIds, sendTurnResponseSchema } from '@companion/shared';
import { buildApp } from '../app.js';
import { authConfig } from '../auth/config.js';
import { provisionAccount } from '../auth/accounts.js';
import { tokenHash } from '../auth/service.js';
import { databaseUrl, openDatabase, type Database } from '../db/database.js';
import { createAdminPool, migratePrisma } from '../test-database.js';
import { conversationService } from './service.js';
import { llmConfig } from './llm.js';
import { fakeConversationProvider, ProviderError } from './provider.js';

const base = new URL(databaseUrl(process.env.TEST_DATABASE_URL));
if (!base.pathname.endsWith('_test')) throw new Error('TEST_DATABASE_URL phải có hậu tố _test.');
const name = `chakra_translation_test_${randomUUID().replaceAll('-', '')}`;
const isolated = new URL(base);
isolated.pathname = `/${name}`;
const origin = 'http://localhost:5173';

describe('bản dịch câu AI trên PostgreSQL thật', () => {
  let admin: Pool;
  let sql: Pool;
  let database: Database;
  let app: ReturnType<typeof buildApp>;
  let created = false;
  let cookieA: string;
  let cookieB: string;
  let logs = '';
  const reply = vi.fn(fakeConversationProvider.reply);
  const translate = vi.fn(fakeConversationProvider.translate);
  const headers = (cookie = cookieA) => ({ origin, 'content-type': 'application/json', cookie });
  const create = async () => {
    const response = await app.inject({ method: 'POST', url: '/conversations', headers: headers(), payload: { topicId: topicIds[0] } });
    expect(response.statusCode).toBe(201);
    return conversationSummarySchema.parse(response.json()).id;
  };
  const send = async (id: string, input: string) => {
    const response = await app.inject({ method: 'POST', url: `/conversations/${id}/turns`, headers: headers(), payload: { turnId: randomUUID(), input } });
    expect(response.statusCode).toBe(200);
    const turn = sendTurnResponseSchema.parse(response.json());
    if (turn.status !== 'replied') throw new Error(`Lượt phải có câu trả lời, nhận ${turn.status}.`);
    return turn;
  };
  const read = async (id: string, cookie = cookieA) => {
    const response = await app.inject({ url: `/conversations/${id}`, headers: headers(cookie) });
    expect(response.statusCode).toBe(200);
    return conversationSchema.parse(response.json());
  };
  const ask = (id: string, turnId: string, options: { cookie?: string; origin?: string; payload?: object } = {}) => app.inject({
    method: 'POST', url: `/conversations/${id}/turns/${turnId}/translation`,
    headers: { origin: options.origin ?? origin, 'content-type': 'application/json', cookie: options.cookie ?? cookieA },
    payload: options.payload ?? {},
  });
  const openApp = async (overrides: Record<string, string> = {}) => {
    const stream = new Writable({ write(chunk, _encoding, done) { logs += chunk.toString(); done(); } });
    app = buildApp({ logger: { stream, serializers: { req: (request) => ({ method: request.method }) },
      redact: ['req.headers.cookie', 'req.headers.authorization', 'res.headers["set-cookie"]'] } },
    await openDatabase(isolated.href), authConfig({ APP_ORIGIN: origin }),
    { llm: { provider: { reply, translate }, config: { ...llmConfig(overrides) } } });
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
    for (const username of ['translation_user_a', 'translation_user_b']) {
      const userId = await provisionAccount(database, username, 'fake-translation-testing-password-123');
      const token = randomBytes(32).toString('hex');
      await sql.query("INSERT INTO auth_sessions (token_hash, user_id, expires_at) VALUES ($1, $2, CURRENT_TIMESTAMP + interval '1 hour')", [tokenHash(token), userId]);
      cookies.push(`chakra-session=${token}`);
    }
    [cookieA, cookieB] = cookies as [string, string];
  }, 20000);
  beforeEach(async () => {
    await sql.query('DELETE FROM conversations');
    await sql.query('DELETE FROM llm_usage');
    logs = '';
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

  it('dịch đúng câu AI đang xem và lần sau dùng bản dịch đã lưu', async () => {
    const id = await create();
    const first = await send(id, 'Hello');
    const second = await send(id, 'I like reading books.');
    const response = await ask(id, first.turnId);
    expect(response.statusCode).toBe(200);
    expect(translationResponseSchema.parse(response.json())).toEqual({
      turnId: first.turnId, status: 'done', translation: `Bản dịch: ${first.answer}`, retryable: false,
    });
    // Chỉ dịch đúng câu của AI, không gửi câu người học sang nhà cung cấp.
    expect(translate).toHaveBeenCalledTimes(1);
    expect(translate.mock.calls[0]![0]).toBe(first.answer);
    expect(translate.mock.calls[0]![0]).not.toBe(second.answer);

    const again = await ask(id, first.turnId);
    expect(again.statusCode).toBe(200);
    expect(translationResponseSchema.parse(again.json())).toEqual(translationResponseSchema.parse(response.json()));
    const detail = await read(id);
    // Mở lại buổi đọc bản đã lưu cho đúng lượt; lượt khác không bị lẫn.
    expect(detail.turns.map((turn) => turn.translation)).toEqual([`Bản dịch: ${first.answer}`, null]);
    expect(translate).toHaveBeenCalledTimes(1);
  });

  it('dịch không tạo lượt mới, không sửa bản chép lời hay trạng thái góp ý', async () => {
    const id = await create();
    const first = await send(id, 'Hello');
    const second = await send(id, 'I like reading books.');
    const before = await read(id);
    const listBefore = await app.inject({ url: '/conversations', headers: headers() });
    expect(listBefore.statusCode).toBe(200);

    expect((await ask(id, second.turnId)).statusCode).toBe(200);

    const after = await read(id);
    expect(after.turns).toHaveLength(2);
    expect(after.turns.map((turn) => ({
      turnId: turn.turnId, input: turn.input, status: turn.status, answer: turn.answer,
    }))).toEqual(before.turns.map((turn) => ({
      turnId: turn.turnId, input: turn.input, status: turn.status, answer: turn.answer,
    })));
    expect(after.turns.map((turn) => turn.translation)).toEqual([null, `Bản dịch: ${second.answer}`]);
    expect(after.feedback).toBeNull();
    expect(first.answer).toBeTruthy();
    const listAfter = await app.inject({ url: '/conversations', headers: headers() });
    const item = (listAfter.json() as { items: { turnCount: number; feedbackStatus: string | null }[] }).items[0]!;
    expect(item).toMatchObject({ turnCount: 2, feedbackStatus: null });
  });

  it('chặn người khác, chưa đăng nhập, sai origin và lượt chưa có câu trả lời', async () => {
    const id = await create();
    const turn = await send(id, 'Hello');
    expect((await ask(id, turn.turnId, { cookie: '' })).statusCode).toBe(401);
    expect((await ask(id, turn.turnId, { origin: 'https://attacker.example' })).statusCode).toBe(403);
    expect((await ask(id, turn.turnId, { cookie: cookieB })).statusCode).toBe(404);
    expect((await ask(randomUUID(), turn.turnId)).statusCode).toBe(404);
    expect((await ask(id, randomUUID())).statusCode).toBe(404);
    expect((await app.inject({ method: 'POST', url: `/conversations/${id}/turns/invalid/translation`,
      headers: headers(), payload: {} })).statusCode).toBe(400);
    expect((await ask(id, turn.turnId, { payload: { extra: true } })).statusCode).toBe(400);

    const failedTurn = randomUUID();
    await sql.query(
      "INSERT INTO conversation_turns (session_id, turn_id, input, status, answer) VALUES ($1, $2, 'Hi', 'failed', NULL)",
      [id, failedTurn]);
    expect((await ask(id, failedTurn)).statusCode).toBe(409);
    const transcribedTurn = randomUUID();
    await sql.query(
      "INSERT INTO conversation_turns (session_id, turn_id, input, status, answer) VALUES ($1, $2, 'Hi', 'transcribed', NULL)",
      [id, transcribedTurn]);
    expect((await ask(id, transcribedTurn)).statusCode).toBe(409);
    expect(translate).not.toHaveBeenCalled();
  });

  it('giữ chỗ mới báo đang dịch, giữ chỗ quá cũ cho dịch lại', async () => {
    const id = await create();
    const turn = await send(id, 'Hello');
    const seed = (age: string) => sql.query(
      `INSERT INTO conversation_translations (session_id, turn_id, user_id, status, reserved_at)
       VALUES ($1, $2, (SELECT user_id FROM conversations WHERE id = $1), 'reserved', CURRENT_TIMESTAMP - interval '${age}')`,
      [id, turn.turnId]);
    await seed('0 minutes');
    expect((await ask(id, turn.turnId)).statusCode).toBe(409);
    expect(translate).not.toHaveBeenCalled();
    await sql.query('DELETE FROM conversation_translations WHERE session_id = $1', [id]);
    await seed('10 minutes');
    expect((await ask(id, turn.turnId)).statusCode).toBe(200);
    expect(translate).toHaveBeenCalledTimes(1);
  });

  it('hạn mức LLM chặn trước khi gọi nhà cung cấp', async () => {
    await app.close();
    await openApp({ LLM_USER_DAILY_REQUESTS: '1' });
    const id = await create();
    const turn = await send(id, 'Hello');
    expect((await ask(id, turn.turnId)).statusCode).toBe(429);
    expect(translate).not.toHaveBeenCalled();
    expect((await read(id)).turns[0]?.translation).toBeNull();
  });

  it('lỗi bị từ chối được thử lại, lỗi chưa xác định thì không gọi lại', async () => {
    const id = await create();
    const first = await send(id, 'Hello');
    translate.mockRejectedValueOnce(new ProviderError('rejected', 429));
    const failed = await ask(id, first.turnId);
    expect(failed.statusCode).toBe(200);
    expect(translationResponseSchema.parse(failed.json())).toEqual({
      turnId: first.turnId, status: 'failed', reason: 'provider', translation: null, retryable: true,
    });
    const retried = await ask(id, first.turnId);
    expect(retried.statusCode).toBe(200);
    expect(translationResponseSchema.parse(retried.json())).toMatchObject({ status: 'done' });

    const second = await send(id, 'I like reading.');
    translate.mockRejectedValueOnce(new ProviderError('invalid'));
    const unknown = await ask(id, second.turnId);
    expect(translationResponseSchema.parse(unknown.json())).toEqual({
      turnId: second.turnId, status: 'unknown', reason: 'invalid', translation: null, retryable: false,
    });
    const callsAfterUnknown = translate.mock.calls.length;
    const repeated = await ask(id, second.turnId);
    expect(translationResponseSchema.parse(repeated.json())).toMatchObject({ status: 'unknown', retryable: false });
    // Kết quả chưa xác định không bao giờ gọi nhà cung cấp lần hai.
    expect(translate).toHaveBeenCalledTimes(callsAfterUnknown);
  });

  it('hết thời gian chờ là chưa xác định và không tự thử lại', async () => {
    await app.close();
    await openApp({ LLM_TIMEOUT_MS: '200' });
    const id = await create();
    const turn = await send(id, 'Hello');
    translate.mockImplementationOnce((_text, signal) => new Promise((_resolve, reject) => {
      signal.addEventListener('abort', () => reject(new Error('aborted')));
    }));
    const response = await ask(id, turn.turnId);
    expect(response.statusCode).toBe(200);
    expect(translationResponseSchema.parse(response.json())).toEqual({
      turnId: turn.turnId, status: 'unknown', reason: 'timeout', translation: null, retryable: false,
    });
    expect((await ask(id, turn.turnId)).statusCode).toBe(200);
    expect(translate).toHaveBeenCalledTimes(1);
  });

  it('hai yêu cầu đồng thời cùng lượt chỉ gọi nhà cung cấp một lần', async () => {
    const id = await create();
    const turn = await send(id, 'Hello');
    let started!: () => void;
    const startedPromise = new Promise<void>((resolve) => { started = resolve; });
    let release!: () => void;
    translate.mockImplementationOnce((text) => {
      started();
      return new Promise((resolve) => { release = () => resolve({ text: `Bản dịch: ${text}`, tokens: 5 }); });
    });
    const first = ask(id, turn.turnId);
    await startedPromise;
    const second = await ask(id, turn.turnId);
    expect(second.statusCode).toBe(409);
    release();
    expect((await first).statusCode).toBe(200);
    expect(translate).toHaveBeenCalledTimes(1);
  });

  it('lượt trong buổi đã kết thúc vẫn dịch được và giữ nguyên góp ý', async () => {
    const id = await create();
    const turn = await send(id, 'Hello');
    const ended = await app.inject({ method: 'POST', url: `/conversations/${id}/end`, headers: headers(), payload: {} });
    expect(ended.statusCode).toBe(200);
    const before = await read(id);
    expect((await ask(id, turn.turnId)).statusCode).toBe(200);
    const after = await read(id);
    expect(after.turns[0]?.translation).toBe(`Bản dịch: ${turn.answer}`);
    expect(after.feedback).toEqual(before.feedback);
    expect(after.turns).toHaveLength(1);
  });

  it('không ghi câu trả lời, bản dịch hay cookie vào log', async () => {
    const id = await create();
    const turn = await send(id, 'Hello');
    expect((await ask(id, turn.turnId)).statusCode).toBe(200);
    expect(logs).not.toContain(turn.answer);
    expect(logs).not.toContain(turn.input);
    expect(logs).not.toContain(`Bản dịch: ${turn.answer}`);
    expect(logs).not.toContain(cookieA.split('=')[1]!);
  });

  it('PostgreSQL cưỡng chế trạng thái và nội dung bản dịch', async () => {
    const id = await create();
    const turn = await send(id, 'Hello');
    const insert = (status: string, text: string | null) => sql.query(
      'INSERT INTO conversation_translations (session_id, turn_id, user_id, status, text) VALUES ($1, $2, (SELECT user_id FROM conversations WHERE id = $1), $3, $4)',
      [id, turn.turnId, status, text]);
    await expect(insert('bogus', null)).rejects.toMatchObject({ code: '23514' });
    await expect(insert('done', null)).rejects.toMatchObject({ code: '23514' });
    await insert('done', 'Xin chào!');
    await expect(sql.query(
      "UPDATE conversation_translations SET status = 'unknown', text = 'Xin chào!' WHERE session_id = $1", [id]))
      .rejects.toMatchObject({ code: '23514' });
  });

  it('dịch vụ từ chối lượt của người khác trước khi gọi nhà cung cấp', async () => {
    const id = await create();
    const turn = await send(id, 'Hello');
    const service = conversationService(database, app.log, { llm: { provider: { reply, translate }, config: llmConfig({}) } });
    const otherUserId = (await sql.query<{ id: string }>(
      'SELECT id FROM users WHERE id <> (SELECT user_id FROM conversations WHERE id = $1)', [id])).rows[0]!.id;
    await expect(service.translation(otherUserId, id, turn.turnId)).rejects.toMatchObject({ statusCode: 404 });
    expect(translate).not.toHaveBeenCalled();
  });
});
