import { randomBytes, randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { conversationPageSchema, conversationSchema, conversationSummarySchema, topicIds, sendTurnResponseSchema } from '@companion/shared';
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
const name = `chakra_difficulty_test_${randomUUID().replaceAll('-', '')}`;
const isolated = new URL(base);
isolated.pathname = `/${name}`;
const origin = 'http://localhost:5173';

describe('độ khó buổi luyện trên PostgreSQL thật', () => {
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
    method: 'PATCH', url: `/conversations/${id}/difficulty`,
    headers: { origin: options.origin ?? origin, 'content-type': 'application/json', cookie: options.cookie ?? cookieA },
    payload,
  });
  const setDifficulty = async (id: string, difficulty: string) => {
    const response = await patch(id, { difficulty });
    expect(response.statusCode).toBe(200);
    return conversationSummarySchema.parse(response.json());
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
  const setAutoDifficulty = async (autoDifficulty: boolean) => {
    const response = await app.inject({
      method: 'PATCH', url: '/preferences', headers: headers(), payload: { autoDifficulty },
    });
    expect(response.statusCode).toBe(200);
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
    for (const username of ['difficulty_user_a', 'difficulty_user_b']) {
      const userId = await provisionAccount(database, username, 'fake-difficulty-testing-password-123');
      const token = randomBytes(32).toString('hex');
      await sql.query("INSERT INTO auth_sessions (token_hash, user_id, expires_at) VALUES ($1, $2, CURRENT_TIMESTAMP + interval '1 hour')", [tokenHash(token), userId]);
      cookies.push(`chakra-session=${token}`);
    }
    [cookieA, cookieB] = cookies as [string, string];
  }, 20000);
  beforeEach(async () => {
    await sql.query('DELETE FROM conversations');
    await sql.query('DELETE FROM llm_usage');
    await sql.query('UPDATE users SET auto_difficulty = true');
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

  it('mặc định Tiêu chuẩn, đổi được và tải lại vẫn giữ mức đã chọn', async () => {
    const summary = await create();
    expect(summary.difficulty).toBe('standard');
    expect((await read(summary.id)).difficulty).toBe('standard');
    expect((await list()).items.find((item) => item.id === summary.id)?.difficulty).toBe('standard');

    expect((await setDifficulty(summary.id, 'easier')).difficulty).toBe('easier');
    expect((await read(summary.id)).difficulty).toBe('easier');
    expect((await list()).items.find((item) => item.id === summary.id)?.difficulty).toBe('easier');

    // Gọi lặp cùng giá trị là idempotent và vẫn trả mức hiện tại.
    expect((await setDifficulty(summary.id, 'easier')).difficulty).toBe('easier');
    expect((await setDifficulty(summary.id, 'harder')).difficulty).toBe('harder');
    expect((await read(summary.id)).difficulty).toBe('harder');
  });

  it('buổi cũ không có cột độ khó đọc thành Tiêu chuẩn và đổi được', async () => {
    const inserted = await sql.query(
      "INSERT INTO conversations (user_id, topic, topic_title) SELECT user_id, NULL, NULL FROM user_accounts WHERE username = 'difficulty_user_a' RETURNING id",
    );
    const id = inserted.rows[0].id as string;
    expect((await read(id)).difficulty).toBe('standard');
    expect((await setDifficulty(id, 'harder')).difficulty).toBe('harder');
    expect((await read(id)).difficulty).toBe('harder');
  });

  it('từ chối giá trị lạ, buổi đã kết thúc, buổi không tồn tại và yêu cầu thiếu quyền', async () => {
    const id = (await create()).id;
    expect((await patch(id, { difficulty: 'extreme' })).statusCode).toBe(400);
    expect((await patch(id, { difficulty: 'standard', userId: randomUUID() })).statusCode).toBe(400);
    expect((await patch(randomUUID(), { difficulty: 'easier' })).statusCode).toBe(404);
    expect((await patch('invalid', { difficulty: 'easier' })).statusCode).toBe(400);
    expect((await patch(id, { difficulty: 'easier' }, { origin: 'https://attacker.example' })).statusCode).toBe(403);
    expect((await app.inject({
      method: 'PATCH', url: `/conversations/${id}/difficulty`,
      headers: { origin, 'content-type': 'application/json' }, payload: { difficulty: 'easier' },
    })).statusCode).toBe(401);

    await sql.query('UPDATE conversations SET ended_at = CURRENT_TIMESTAMP WHERE id = $1', [id]);
    expect((await patch(id, { difficulty: 'harder' })).statusCode).toBe(409);
    expect((await read(id)).difficulty).toBe('standard');
  });

  it('người dùng khác không đọc hoặc đổi được độ khó buổi của chủ sở hữu', async () => {
    const id = (await create()).id;
    expect((await patch(id, { difficulty: 'harder' }, { cookie: cookieB })).statusCode).toBe(404);
    const otherRead = await app.inject({ url: `/conversations/${id}`, headers: headers(cookieB) });
    expect(otherRead.statusCode).toBe(404);
    expect(otherRead.json()).not.toHaveProperty('difficulty');
    expect((await list(cookieB)).items.some((item) => item.id === id)).toBe(false);
    expect((await read(id)).difficulty).toBe('standard');
  });

  it('đổi độ khó không tạo lượt, không sửa bản chép lời và không gọi nhà cung cấp', async () => {
    const id = (await create()).id;
    await send(id, 'Hello');
    const before = await read(id);
    const callsBefore = reply.mock.calls.length;
    const usageBefore = (await sql.query('SELECT used_tokens FROM llm_usage')).rows;

    expect((await setDifficulty(id, 'harder')).difficulty).toBe('harder');

    const after = await read(id);
    expect(after.turns).toEqual(before.turns);
    expect(after.feedback).toBeNull();
    expect(reply.mock.calls.length).toBe(callsBefore);
    expect(await count('llm_usage')).toBe(usageBefore.length);
    expect((await sql.query('SELECT used_tokens FROM llm_usage')).rows).toEqual(usageBefore);
    expect(await count('conversation_translations')).toBe(0);
    expect(await count('tts_usage')).toBe(0);
    expect(await count('stt_usage')).toBe(0);
  });

  it('độ khó áp dụng cho lượt AI kế tiếp, câu đã trả lời không bị sửa', async () => {
    const id = (await create()).id;

    const first = await send(id, 'Hello');
    const standardPrompt = reply.mock.calls.at(-1)![2];
    expect(standardPrompt).toContain('short, simple sentences');
    expect(standardPrompt).not.toContain('Make it easier');
    expect(standardPrompt).not.toContain('Make it a little harder');

    await setDifficulty(id, 'easier');
    const second = await send(id, 'I like music.');
    expect(reply.mock.calls.at(-1)![2]).toContain('Make it easier');

    await setDifficulty(id, 'harder');
    await send(id, 'I listen to music every day.');
    const harderPrompt = reply.mock.calls.at(-1)![2];
    expect(harderPrompt).toContain('Make it a little harder');
    expect(harderPrompt).toContain('A1-B2');

    // Hai câu đã trả lời trước đó giữ nguyên nội dung và vẫn đọc được.
    const detail = await read(id);
    expect(detail.turns.slice(0, 2).map((turn) => turn.answer)).toEqual([first.answer, second.answer]);
    expect(detail.difficulty).toBe('harder');
  });

  const long = 'I usually practice English with my friends after work because it is fun and useful for my job';

  it('tự giảm độ khó sau ba lượt ngắn và chỉ lượt AI kế tiếp dùng mức mới', async () => {
    const id = (await create()).id;
    const hello = await send(id, 'Hello');
    const yes = await send(id, 'Yes');
    await send(id, 'No');
    const usageBefore = await count('llm_usage');

    const adjusted = await send(id, 'Ok');
    expect(adjusted).toMatchObject({ status: 'replied', difficulty: 'easier', autoAdjustedFrom: 'standard' });
    expect(reply.mock.calls.at(-1)![2]).toContain('Make it easier');
    // Không gọi thêm LLM/TTS và không tăng hạn mức.
    expect(reply).toHaveBeenCalledTimes(4);
    expect(await count('llm_usage')).toBe(usageBefore + 1);
    expect(await count('tts_usage')).toBe(0);

    const detail = await read(id);
    expect(detail.difficulty).toBe('easier');
    expect(detail.turns.map((turn) => turn.input)).toEqual(['Hello', 'Yes', 'No', 'Ok']);
    expect(detail.turns.slice(0, 2).map((turn) => turn.answer)).toEqual([hello.answer, yes.answer]);
    const hold = await sql.query('SELECT auto_difficulty_hold_until FROM conversations WHERE id = $1', [id]);
    expect(hold.rows[0]).toEqual({ auto_difficulty_hold_until: 7 });
  });

  it('tự tăng độ khó sau bốn lượt dài', async () => {
    const id = (await create()).id;
    for (let index = 0; index < 4; index++) await send(id, long);

    const adjusted = await send(id, long);
    expect(adjusted).toMatchObject({ difficulty: 'harder', autoAdjustedFrom: 'standard' });
    expect(reply.mock.calls.at(-1)![2]).toContain('Make it a little harder');
    expect((await read(id)).difficulty).toBe('harder');
  });

  it('tắt tự điều chỉnh thì giữ nguyên mức và không đặt khoảng tạm dừng', async () => {
    const id = (await create()).id;
    await setAutoDifficulty(false);
    for (let index = 0; index < 4; index++) await send(id, long);

    const last = await send(id, long);
    expect(last).toMatchObject({ difficulty: 'standard', autoAdjustedFrom: null });
    expect(reply.mock.calls.at(-1)![2]).not.toContain('Make it a little harder');
    expect((await read(id)).difficulty).toBe('standard');
    const hold = await sql.query('SELECT auto_difficulty_hold_until FROM conversations WHERE id = $1', [id]);
    expect(hold.rows[0]).toEqual({ auto_difficulty_hold_until: null });
  });

  it('chọn thủ công tạm dừng tự điều chỉnh ba lượt', async () => {
    const id = (await create()).id;
    for (let index = 0; index < 3; index++) await send(id, long);

    await setDifficulty(id, 'standard');
    for (let index = 0; index < 3; index++) {
      const held = await send(id, long);
      expect(held).toMatchObject({ difficulty: 'standard', autoAdjustedFrom: null });
    }

    const released = await send(id, long);
    expect(released).toMatchObject({ difficulty: 'harder', autoAdjustedFrom: 'standard' });
  });

  it('lượt lỗi được tính là tín hiệu quá khó', async () => {
    const id = (await create()).id;
    await send(id, 'Hello');
    await send(id, 'Yes');
    reply.mockRejectedValueOnce(new ProviderError('rejected'));
    const failure = await app.inject({
      method: 'POST', url: `/conversations/${id}/turns`, headers: headers(), payload: { turnId: randomUUID(), input: 'No' },
    });
    expect(failure.statusCode).toBe(200);
    expect(sendTurnResponseSchema.parse(failure.json())).toMatchObject({ status: 'failed', autoAdjustedFrom: null });

    const adjusted = await send(id, 'Ok');
    expect(adjusted).toMatchObject({ difficulty: 'easier', autoAdjustedFrom: 'standard' });
    expect(reply.mock.calls.at(-1)![2]).toContain('Make it easier');
  });

  it('gửi lặp cùng lượt không tự đổi lại và không gọi AI lần hai', async () => {
    const id = (await create()).id;
    await send(id, 'Hello');
    await send(id, 'Yes');
    await send(id, 'No');
    const turnId = randomUUID();

    expect((await send(id, 'Ok', turnId)).difficulty).toBe('easier');
    const again = await send(id, 'Ok', turnId);
    expect(again).toMatchObject({ turnId, difficulty: 'easier', autoAdjustedFrom: null });
    expect(reply).toHaveBeenCalledTimes(4);
  });
});
