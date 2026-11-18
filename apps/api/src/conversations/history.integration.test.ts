import { randomBytes, randomUUID } from 'node:crypto';
import { Writable } from 'node:stream';
import type { Pool } from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  conversationEndResponseSchema, conversationNoteSchema, conversationPageSchema, conversationSchema,
  conversationSummarySchema, practiceProgressSchema, topicIds,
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
const name = `chakra_history_test_${randomUUID().replaceAll('-', '')}`;
const isolated = new URL(base);
isolated.pathname = `/${name}`;
const origin = 'http://localhost:5173';
const feedbackContent = {
  priority: 'Dùng thì quá khứ cho hành động đã xong',
  explanation: 'Hành động đã xảy ra nên động từ cần ở thì quá khứ.',
  example: 'I went to school yesterday.',
};

describe('lịch sử, ghi chú và tiến bộ trên PostgreSQL thật', () => {
  let admin: Pool;
  let sql: Pool;
  let database: Database;
  let app: ReturnType<typeof buildApp>;
  let created = false;
  let cookieA: string;
  let cookieB: string;
  let logs = '';
  const reply = vi.fn(async (messages: Parameters<typeof fakeConversationProvider.reply>[0], signal: AbortSignal, systemPrompt: string) => {
    if (systemPrompt.includes('English writing coach')) return { text: JSON.stringify(feedbackContent), tokens: 50 };
    return fakeConversationProvider.reply(messages, signal, systemPrompt);
  });
  const headers = (cookie = cookieA) => ({ origin, 'content-type': 'application/json', cookie });
  const create = async (topicId: string = topicIds[0], cookie = cookieA) => {
    const response = await app.inject({ method: 'POST', url: '/conversations', headers: headers(cookie), payload: { topicId } });
    expect(response.statusCode).toBe(201);
    return conversationSummarySchema.parse(response.json()).id;
  };
  const send = (id: string, input = 'Hello!') => app.inject({
    method: 'POST', url: `/conversations/${id}/turns`, headers: headers(), payload: { turnId: randomUUID(), input },
  });
  const end = async (id: string) => {
    const response = await app.inject({ method: 'POST', url: `/conversations/${id}/end`, headers: headers(), payload: {} });
    expect(response.statusCode).toBe(200);
    return conversationEndResponseSchema.parse(response.json());
  };
  const read = async (id: string, cookie = cookieA) => {
    const response = await app.inject({ url: `/conversations/${id}`, headers: headers(cookie) });
    expect(response.statusCode).toBe(200);
    return conversationSchema.parse(response.json());
  };
  const list = async (query = '', cookie = cookieA) => {
    const response = await app.inject({ url: `/conversations${query}`, headers: headers(cookie) });
    expect(response.statusCode).toBe(200);
    return conversationPageSchema.parse(response.json());
  };
  const progress = async (cookie = cookieA) => {
    const response = await app.inject({ url: '/progress', headers: headers(cookie) });
    expect(response.statusCode).toBe(200);
    return practiceProgressSchema.parse(response.json());
  };
  const putNote = (id: string, payload: object, cookie = cookieA) => app.inject({
    method: 'PUT', url: `/conversations/${id}/note`, headers: headers(cookie), payload,
  });
  const deleteNote = (id: string, cookie = cookieA) => app.inject({
    method: 'DELETE', url: `/conversations/${id}/note`, headers: headers(cookie), payload: {},
  });
  const setCreatedAt = (id: string, value: string) => sql.query('UPDATE conversations SET created_at = $2 WHERE id = $1', [id, value]);
  const openApp = async () => {
    const stream = new Writable({ write(chunk, _encoding, done) { logs += chunk.toString(); done(); } });
    app = buildApp({ logger: { stream, serializers: { req: (request) => ({ method: request.method }) },
      redact: ['req.headers.cookie', 'req.headers.authorization', 'res.headers["set-cookie"]'] } },
    await openDatabase(isolated.href), authConfig({ APP_ORIGIN: origin }),
    { llm: { provider: { reply, translate: fakeConversationProvider.translate }, config: { ...llmConfig({}), timeoutMs: 300 } } });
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
    for (const username of ['history_user_a', 'history_user_b']) {
      const userId = await provisionAccount(database, username, 'fake-history-testing-password-123');
      const token = randomBytes(32).toString('hex');
      await sql.query("INSERT INTO auth_sessions (token_hash, user_id, expires_at) VALUES ($1, $2, CURRENT_TIMESTAMP + interval '1 hour')", [tokenHash(token), userId]);
      cookies.push(`chakra-session=${token}`);
    }
    [cookieA, cookieB] = cookies as [string, string];
  }, 15000);
  beforeEach(async () => {
    await sql.query('DELETE FROM session_locks');
    await sql.query('DELETE FROM conversation_notes');
    await sql.query('DELETE FROM conversation_feedback');
    await sql.query('DELETE FROM conversations');
    await sql.query('DELETE FROM llm_usage');
    logs = '';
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

  it('phân trang theo con trỏ, không tải toàn bộ và không lặp buổi', async () => {
    const oldest = await create();
    const middle = await create(topicIds[1]);
    const newest = await create(topicIds[2]);
    // Đặt thời điểm cố định: nhiều buổi tạo liên tiếp có thể trùng mili giây.
    await setCreatedAt(oldest, '2026-11-01T10:00:00Z');
    await setCreatedAt(middle, '2026-11-02T10:00:00Z');
    await setCreatedAt(newest, '2026-11-03T10:00:00Z');

    const first = await list('?limit=2');
    expect(first.total).toBe(3);
    expect(first.items.map((item) => item.id)).toEqual([newest, middle]);
    expect(first.nextCursor).toBe(middle);

    const second = await list(`?limit=2&cursor=${first.nextCursor}`);
    expect(second.total).toBe(3);
    expect(second.items.map((item) => item.id)).toEqual([oldest]);
    expect(second.nextCursor).toBeNull();
    // Trang hai không lặp lại buổi đã thấy ở trang một.
    expect(second.items.some((item) => item.id === newest || item.id === middle)).toBe(false);
  });

  it('danh sách có chủ đề, số lượt, trạng thái kết thúc và góp ý; mở lại đủ dữ liệu', async () => {
    const id = await create();
    expect((await send(id, 'Hello!')).statusCode).toBe(200);
    expect((await send(id, 'I like tea.')).statusCode).toBe(200);
    const ended = await end(id);

    const item = (await list()).items[0]!;
    expect(item).toMatchObject({
      id,
      turnCount: 2,
      endedAt: ended.endedAt,
      feedbackStatus: 'done',
    });
    expect(item.topicTitle).not.toBeNull();

    const detail = await read(id);
    expect(detail.turns.map((turn) => turn.input)).toEqual(['Hello!', 'I like tea.']);
    expect(detail.feedback?.status).toBe('done');
    expect(detail.note).toBeNull();
  });

  it('tạo, sửa, xóa ghi chú và người B không đọc/sửa ghi chú của A', async () => {
    const id = await create();
    const first = await putNote(id, { content: '  Từ vựng: order a latte  ' });
    expect(first.statusCode).toBe(200);
    const note = conversationNoteSchema.parse(first.json());
    expect(note.content).toBe('Từ vựng: order a latte');
    expect(note.updatedAt).toBe(note.createdAt);
    expect((await read(id)).note?.content).toBe('Từ vựng: order a latte');

    const updated = await putNote(id, { content: 'Ghi chú mới: hỏi lại giá' });
    expect(updated.statusCode).toBe(200);
    expect(conversationNoteSchema.parse(updated.json()).content).toBe('Ghi chú mới: hỏi lại giá');
    expect((await read(id)).note?.content).toBe('Ghi chú mới: hỏi lại giá');

    // Người B nhận 404 như buổi không tồn tại, không đọc/sửa/xóa được ghi chú.
    expect((await app.inject({ url: `/conversations/${id}`, headers: headers(cookieB) })).statusCode).toBe(404);
    expect((await putNote(id, { content: 'Sửa trộm' }, cookieB)).statusCode).toBe(404);
    expect((await deleteNote(id, cookieB)).statusCode).toBe(404);
    expect((await read(id)).note?.content).toBe('Ghi chú mới: hỏi lại giá');

    expect((await deleteNote(id)).statusCode).toBe(204);
    expect((await read(id)).note).toBeNull();
    // Xóa lại vẫn an toàn và không xóa buổi.
    expect((await deleteNote(id)).statusCode).toBe(204);
    expect((await read(id)).id).toBe(id);
    const rows = await sql.query('SELECT count(*)::int AS count FROM conversation_notes');
    expect(rows.rows[0].count).toBe(0);
  });

  it('từ chối ghi chú rỗng, quá dài, sai trường, sai mã và thiếu CSRF', async () => {
    const id = await create();
    expect((await putNote(id, { content: '   ' })).statusCode).toBe(400);
    expect((await putNote(id, { content: 'x'.repeat(2001) })).statusCode).toBe(400);
    expect((await putNote(id, { content: 'Hợp lệ', userId: randomUUID() })).statusCode).toBe(400);
    expect((await putNote('invalid', { content: 'Hợp lệ' })).statusCode).toBe(400);
    expect((await app.inject({
      method: 'PUT', url: `/conversations/${id}/note`,
      headers: { cookie: cookieA, origin: 'https://attacker.example', 'content-type': 'application/json' },
      payload: { content: 'Hợp lệ' },
    })).statusCode).toBe(403);
    expect((await app.inject({ method: 'PUT', url: `/conversations/${id}/note`, headers: headers(), payload: { content: 'Hợp lệ' } })).statusCode).toBe(200);
  });

  it('không ghi nội dung ghi chú vào log', async () => {
    const id = await create();
    const secret = 'private learning note sentence';
    expect((await putNote(id, { content: secret })).statusCode).toBe(200);
    await read(id);
    expect(logs).not.toContain(secret);
    expect(logs).not.toContain('chakra-session=');
  });

  it('số tiến bộ khớp dữ liệu thật và không suy ra trình độ', async () => {
    const first = await create();
    expect((await send(first, 'Hello!')).statusCode).toBe(200);
    expect((await send(first, 'I like tea.')).statusCode).toBe(200);
    await end(first);
    const second = await create();
    expect((await send(second, 'Good morning.')).statusCode).toBe(200);
    const empty = await create();

    // Đặt ngày UTC cố định để kiểm tra số ngày luyện độc lập với lúc chạy kiểm thử.
    await sql.query(`UPDATE conversations SET created_at = '2026-11-01T10:00:00Z' WHERE id = $1`, [first]);
    await sql.query(`UPDATE conversations SET created_at = '2026-11-02T10:00:00Z' WHERE id = $1`, [second]);
    await sql.query(`UPDATE conversations SET created_at = '2026-11-03T10:00:00Z' WHERE id = $1`, [empty]);

    const result = await progress();
    expect(result).toEqual({
      endedSessions: 1,
      totalTurns: 3,
      practiceDays: 2,
      lastPracticedAt: '2026-11-02T10:00:00.000Z',
    });

    const db = await sql.query<{ ended: number; turns: number }>(`
      SELECT
        (SELECT count(*)::int FROM conversations c JOIN user_accounts a ON a.user_id = c.user_id
          WHERE a.username = 'history_user_a' AND c.ended_at IS NOT NULL) AS ended,
        (SELECT count(*)::int FROM conversation_turns t JOIN conversations c ON c.id = t.session_id
          JOIN user_accounts a ON a.user_id = c.user_id WHERE a.username = 'history_user_a') AS turns`);
    expect(result.endedSessions).toBe(db.rows[0]!.ended);
    expect(result.totalTurns).toBe(db.rows[0]!.turns);

    // Người B không thấy dữ liệu của A.
    expect(await progress(cookieB)).toEqual({ endedSessions: 0, totalTurns: 0, practiceDays: 0, lastPracticedAt: null });
  });

  it('từ chối tham số phân trang sai và con trỏ của người khác', async () => {
    const mine = await create();
    const older = await create(topicIds[1]);
    const foreign = await create(topicIds[2], cookieB);
    await setCreatedAt(mine, '2026-11-02T10:00:00Z');
    await setCreatedAt(older, '2026-11-01T10:00:00Z');
    for (const query of ['?limit=0', '?limit=51', '?limit=abc', '?cursor=invalid', '?limit=2&extra=1']) {
      expect((await app.inject({ url: `/conversations${query}`, headers: headers() })).statusCode).toBe(400);
    }
    expect((await app.inject({ url: `/conversations?cursor=${foreign}`, headers: headers() })).statusCode).toBe(400);
    expect((await list(`?cursor=${mine}`)).items.map((item) => item.id)).toEqual([older]);
    expect((await app.inject({ url: '/progress' })).statusCode).toBe(401);
  });
});
