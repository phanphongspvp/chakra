import { randomBytes, randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { conversationPageSchema, conversationSchema, conversationSummarySchema, sendTurnResponseSchema } from '@companion/shared';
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
const name = `chakra_level_test_${randomUUID().replaceAll('-', '')}`;
const isolated = new URL(base);
isolated.pathname = `/${name}`;
const origin = 'http://localhost:5173';

describe('mức CEFR của buổi luyện trên PostgreSQL thật (CHAKRA-149)', () => {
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
  const create = async (topicId = 'morning-routines', cookie = cookieA) => {
    const response = await app.inject({
      method: 'POST', url: '/conversations', headers: headers(cookie), payload: { topicId },
    });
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
    method: 'PATCH', url: `/conversations/${id}/level`,
    headers: { origin: options.origin ?? origin, 'content-type': 'application/json', cookie: options.cookie ?? cookieA },
    payload,
  });
  const setLevel = async (id: string, level: string) => {
    const response = await patch(id, { level });
    expect(response.statusCode).toBe(200);
    return conversationSummarySchema.parse(response.json());
  };
  const send = async (id: string, input: string, turnId: string = randomUUID()) => {
    const response = await app.inject({
      method: 'POST', url: `/conversations/${id}/turns`, headers: headers(), payload: { turnId, input },
    });
    expect(response.statusCode).toBe(200);
    const turn = sendTurnResponseSchema.parse(response.json());
    if (turn.status !== 'replied') throw new Error(`Lượt phải có câu trả lời, nhận ${turn.status}.`);
    return turn;
  };
  const end = async (id: string) => {
    const response = await app.inject({
      method: 'POST', url: `/conversations/${id}/end`, headers: headers(), payload: {},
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
    for (const username of ['level_user_a', 'level_user_b']) {
      const userId = await provisionAccount(database, username, 'fake-level-testing-password-123');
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

  it('buổi mới mở đúng mức của chủ đề: A1, A2 và B1', async () => {
    expect((await create('morning-routines')).level).toBe('A1');
    expect((await create('your-hometown')).level).toBe('A2');
    expect((await create('work-and-study')).level).toBe('B1');

    const b1 = (await list()).items.find((item) => item.topic === 'work-and-study');
    expect(b1?.level).toBe('B1');
  });

  it('đổi mức chỉ lưu cho buổi hiện tại, idempotent và không tạo lượt hay gọi nhà cung cấp', async () => {
    const id = (await create('work-and-study')).id;
    await send(id, 'Hello');
    const before = await read(id);
    const callsBefore = reply.mock.calls.length;

    expect((await setLevel(id, 'A1')).level).toBe('A1');
    expect((await read(id)).level).toBe('A1');
    expect((await list()).items.find((item) => item.id === id)?.level).toBe('A1');
    // Gọi lặp cùng mức là idempotent và vẫn trả mức hiện tại.
    expect((await setLevel(id, 'A1')).level).toBe('A1');

    const after = await read(id);
    expect(after.turns).toEqual(before.turns);
    expect(reply.mock.calls.length).toBe(callsBefore);
    expect(await count('llm_usage')).toBe(1);
    expect(await count('conversation_translations')).toBe(0);
    expect(await count('tts_usage')).toBe(0);
    expect(await count('stt_usage')).toBe(0);
  });

  it('lượt kế tiếp dùng chỉ dẫn CEFR của mức mới, lượt đã trả lời giữ nguyên', async () => {
    const id = (await create('work-and-study')).id;
    const b1 = await send(id, 'Hello');
    expect(reply.mock.calls.at(-1)![2]).toContain('CEFR B1');

    await setLevel(id, 'A1');
    const a1 = await send(id, 'I like music.');
    expect(reply.mock.calls.at(-1)![2]).toContain('CEFR A1');
    expect(reply.mock.calls.at(-1)![2]).not.toContain('CEFR B1');

    await setLevel(id, 'A2');
    await send(id, 'I listen to music every day.');
    expect(reply.mock.calls.at(-1)![2]).toContain('CEFR A2');

    const detail = await read(id);
    expect(detail.level).toBe('A2');
    expect(detail.turns.slice(0, 2).map((turn) => turn.answer)).toEqual([b1.answer, a1.answer]);
    // Gửi lặp cùng lượt trả mức hiện tại và không gọi AI lần hai.
    expect((await send(id, 'I like music.', a1.turnId)).level).toBe('A2');
    expect(reply).toHaveBeenCalledTimes(3);
  });

  it('mức không được nhớ giữa hai buổi cùng chủ đề B1', async () => {
    const first = await create('work-and-study');
    await setLevel(first.id, 'A1');
    await send(first.id, 'Hello');
    await end(first.id);

    const second = await create('work-and-study');
    expect(second.level).toBe('B1');
    expect((await read(second.id)).level).toBe('B1');
  });

  it('đổi chủ đề giữa buổi không đổi mức đang dùng', async () => {
    const id = (await create('work-and-study')).id;
    await setLevel(id, 'A1');
    const changed = await app.inject({
      method: 'PATCH', url: `/conversations/${id}/topic`, headers: headers(), payload: { topicId: 'morning-routines' },
    });
    expect(changed.statusCode).toBe(200);
    expect(conversationSummarySchema.parse(changed.json()).level).toBe('A1');

    await send(id, 'Hello');
    expect(reply.mock.calls.at(-1)![2]).toContain('CEFR A1');
    expect((await read(id)).level).toBe('A1');
  });

  it('từ chối mức lạ, buổi đã kết thúc, buổi không tồn tại và yêu cầu thiếu quyền', async () => {
    const id = (await create()).id;
    expect((await patch(id, { level: 'B2' })).statusCode).toBe(400);
    expect((await patch(id, { level: 'standard' })).statusCode).toBe(400);
    expect((await patch(id, { level: 'A1', userId: randomUUID() })).statusCode).toBe(400);
    expect((await patch(randomUUID(), { level: 'A1' })).statusCode).toBe(404);
    expect((await patch('invalid', { level: 'A1' })).statusCode).toBe(400);
    expect((await patch(id, { level: 'A1' }, { origin: 'https://attacker.example' })).statusCode).toBe(403);
    expect((await app.inject({
      method: 'PATCH', url: `/conversations/${id}/level`,
      headers: { origin, 'content-type': 'application/json' }, payload: { level: 'A1' },
    })).statusCode).toBe(401);

    await sql.query('UPDATE conversations SET ended_at = CURRENT_TIMESTAMP WHERE id = $1', [id]);
    expect((await patch(id, { level: 'B1' })).statusCode).toBe(409);
    expect((await read(id)).level).toBe('A1');
  });

  it('người dùng khác không đọc hoặc đổi được mức buổi của chủ sở hữu', async () => {
    const id = (await create()).id;
    expect((await patch(id, { level: 'B1' }, { cookie: cookieB })).statusCode).toBe(404);
    const otherRead = await app.inject({ url: `/conversations/${id}`, headers: headers(cookieB) });
    expect(otherRead.statusCode).toBe(404);
    expect(otherRead.json()).not.toHaveProperty('level');
    expect((await list(cookieB)).items.some((item) => item.id === id)).toBe(false);
    expect((await read(id)).level).toBe('A1');
  });

  it('các API độ khó và tùy chọn cũ không còn tồn tại', async () => {
    const id = (await create()).id;
    const difficulty = await app.inject({
      method: 'PATCH', url: `/conversations/${id}/difficulty`, headers: headers(), payload: { difficulty: 'easier' },
    });
    expect(difficulty.statusCode).toBe(404);
    expect((await app.inject({ url: '/preferences', headers: headers() })).statusCode).toBe(404);
    expect((await app.inject({
      method: 'PATCH', url: '/preferences', headers: headers(), payload: { autoDifficulty: false },
    })).statusCode).toBe(404);
    const me = await app.inject({ url: '/auth/me', headers: headers() });
    expect(me.statusCode).toBe(200);
    expect(me.json()).not.toHaveProperty('user.autoDifficulty');
  });
});
