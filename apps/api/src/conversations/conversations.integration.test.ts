import { randomBytes, randomUUID } from 'node:crypto';
import { Writable } from 'node:stream';
import type { Pool } from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { conversationPageSchema, conversationSchema, conversationSummarySchema, dailyTopicResponseSchema, topicIds, topics } from '@companion/shared';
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
const name = `chakra_conversation_test_${randomUUID().replaceAll('-', '')}`;
const isolated = new URL(base);
isolated.pathname = `/${name}`;
const origin = 'http://localhost:5173';

describe('buổi hội thoại trên PostgreSQL thật', () => {
  let admin: Pool;
  let sql: Pool;
  let database: Database;
  let app: ReturnType<typeof buildApp>;
  let created = false;
  let cookieA: string;
  let cookieB: string;
  let logs = '';
  const reply = vi.fn(fakeConversationProvider.reply);
  const headers = () => ({ origin, 'content-type': 'application/json', cookie: cookieA });
  const create = async (topicId: string = topicIds[0], cookie = cookieA) => {
    const response = await app.inject({ method: 'POST', url: '/conversations', headers: { ...headers(), cookie }, payload: { topicId } });
    expect(response.statusCode).toBe(201);
    return conversationSummarySchema.parse(response.json()).id;
  };
  const send = (id: string, turnId = randomUUID(), input = 'Hello!') => app.inject({
    method: 'POST', url: `/conversations/${id}/turns`, headers: headers(), payload: { turnId, input },
  });
  const saveNote = async (id: string, content: string) => {
    const response = await app.inject({
      method: 'PUT', url: `/conversations/${id}/note`, headers: headers(), payload: { content },
    });
    expect(response.statusCode).toBe(200);
  };
  const read = async (id: string) => {
    const response = await app.inject({ url: `/conversations/${id}`, headers: headers() });
    expect(response.statusCode).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');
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
    const cookies = [];
    for (const username of ['chat_user_a', 'chat_user_b']) {
      const userId = await provisionAccount(database, username, 'fake-chat-testing-password-123');
      const token = randomBytes(32).toString('hex');
      await sql.query("INSERT INTO auth_sessions (token_hash, user_id, expires_at) VALUES ($1, $2, CURRENT_TIMESTAMP + interval '1 hour')", [tokenHash(token), userId]);
      cookies.push(`chakra-session=${token}`);
    }
    [cookieA, cookieB] = cookies as [string, string];
  }, 15000);
  beforeEach(async () => { await sql.query('DELETE FROM llm_usage'); logs = ''; reply.mockReset().mockImplementation(fakeConversationProvider.reply); await openApp(); });
  afterEach(async () => { await app?.close(); });
  afterAll(async () => {
    await database?.$disconnect();
    await sql?.end();
    try { if (created) await admin.query(`DROP DATABASE "${name}" WITH (FORCE)`); }
    finally { await admin?.end(); }
  });

  it('lưu 3 lượt, đúng thứ tự và mở lại sau khi khởi động app mới', async () => {
    const id = await create();
    for (const input of ['Hello!', 'I like music.', 'I play guitar.']) {
      expect((await send(id, randomUUID(), input)).json().status).toBe('replied');
    }
    await app.close();
    await openApp();
    expect((await read(id)).turns.map((turn) => turn.input)).toEqual(['Hello!', 'I like music.', 'I play guitar.']);
    const listed = await app.inject({ url: '/conversations', headers: headers() });
    expect(conversationPageSchema.parse(listed.json()).items.some((item) => item.id === id)).toBe(true);
    expect((await send(id)).statusCode).toBe(200);
  });

  it('từ chối mọi thao tác thiếu phiên và CSRF', async () => {
    const id = await create();
    for (const url of ['/conversations', `/conversations/${id}`, '/topics/today']) {
      expect((await app.inject({ url })).statusCode).toBe(401);
    }
    for (const url of ['/conversations', `/conversations/${id}/turns`]) {
      expect((await app.inject({ method: 'POST', url, headers: { origin }, payload: {} })).statusCode).toBe(401);
      expect((await app.inject({ method: 'POST', url, headers: { cookie: cookieA, origin: 'https://attacker.example' }, payload: {} })).statusCode).toBe(403);
    }
  });

  it('người B không đọc/ghi buổi A bằng URL/query/header/body', async () => {
    const id = await create();
    expect((await app.inject({ url: `/conversations/${id}?userId=chat_user_a`, headers: { cookie: cookieB, 'x-user-id': 'chat_user_a' } })).statusCode).toBe(404);
    expect((await app.inject({ method: 'POST', url: `/conversations/${id}/turns`, headers: { ...headers(), cookie: cookieB }, payload: { turnId: randomUUID(), input: 'Hello!' } })).statusCode).toBe(404);
    expect(conversationPageSchema.parse((await app.inject({ url: '/conversations', headers: { cookie: cookieB } })).json())).toMatchObject({ items: [], total: 0, nextCursor: null });
    expect((await app.inject({ method: 'POST', url: '/conversations', headers: headers(), payload: { userId: randomUUID() } })).statusCode).toBe(400);
    expect(reply).not.toHaveBeenCalled();
  });

  it('chủ đề hôm nay ổn định và buổi học lưu, mở lại đúng chủ đề', async () => {
    const today = await app.inject({ url: '/topics/today', headers: headers() });
    expect(today.statusCode).toBe(200);
    expect(today.headers['cache-control']).toBe('no-store');
    const first = dailyTopicResponseSchema.parse(today.json());
    expect(topicIds).toContain(first.topicId);
    expect(dailyTopicResponseSchema.parse((await app.inject({ url: '/topics/today', headers: headers() })).json())).toEqual(first);

    const chosen = topics[3];
    const id = await create(chosen.id);
    expect((await read(id)).topic).toBe(chosen.id);
    expect((await read(id)).topicTitle).toBe(chosen.title);
    const listed = await app.inject({ url: '/conversations', headers: headers() });
    expect(conversationPageSchema.parse(listed.json()).items[0]?.topicTitle).toBe(chosen.title);

    expect((await send(id, randomUUID(), 'Hello!')).statusCode).toBe(200);
    expect(reply).toHaveBeenCalledTimes(1);
    const prompt = reply.mock.calls[0]![2] as string;
    expect(prompt).toContain(chosen.title);
    expect(prompt).toContain(chosen.description);
  });

  it('từ chối mã chủ đề lạ và vẫn mở được buổi cũ không có chủ đề', async () => {
    expect((await app.inject({ method: 'POST', url: '/conversations', headers: headers(), payload: {} })).statusCode).toBe(400);
    expect((await app.inject({ method: 'POST', url: '/conversations', headers: headers(), payload: { topicId: 'missing-topic' } })).statusCode).toBe(400);

    const legacy = await sql.query<{ id: string }>(
      `INSERT INTO conversations (user_id, level) SELECT user_id, 'A1' FROM user_accounts WHERE username = 'chat_user_a' RETURNING id`);
    const id = legacy.rows[0]!.id;
    expect((await read(id)).topic).toBeNull();
    expect((await read(id)).topicTitle).toBeNull();
    expect((await send(id)).statusCode).toBe(200);
    expect(reply).toHaveBeenCalled();
    // Ràng buộc database chặn cả dữ liệu ghi trực tiếp, không chỉ validation HTTP.
    await expect(sql.query("UPDATE conversations SET topic = 'Bad Topic' WHERE id = $1", [id])).rejects.toThrow();
    await expect(sql.query("UPDATE conversations SET topic_title = 'No topic' WHERE id = $1", [id])).rejects.toThrow();

    // Buổi có chủ đề đã bị bỏ khỏi danh sách hiện tại vẫn giữ tiêu đề đã lưu.
    const retired = await sql.query<{ id: string }>(
      `INSERT INTO conversations (user_id, topic, topic_title, level) SELECT user_id, 'retired-topic', 'Retired topic', 'A1' FROM user_accounts WHERE username = 'chat_user_a' RETURNING id`);
    expect((await read(retired.rows[0]!.id)).topicTitle).toBe('Retired topic');
  });

  it('kiểm tra hợp đồng trước khi gọi AI và chuẩn hóa khoảng trắng', async () => {
    const id = await create();
    for (const input of ['', '   ', 'a'.repeat(2001)]) expect((await send(id, randomUUID(), input)).statusCode).toBe(400);
    expect((await app.inject({ method: 'POST', url: `/conversations/${id}/turns`, headers: headers(), payload: { turnId: 'invalid', input: 'Hi' } })).statusCode).toBe(400);
    expect((await app.inject({ url: '/conversations/invalid', headers: headers() })).statusCode).toBe(400);
    expect(reply).not.toHaveBeenCalled();
    expect((await send(id, randomUUID(), '  Hello!  ')).json().input).toBe('Hello!');
  });

  it('gửi đồng thời hoặc gửi lại chỉ lưu và xử lý một lượt', async () => {
    const id = await create();
    const turnId = randomUUID();
    const responses = await Promise.all([send(id, turnId), send(id, turnId), send(id, turnId)]);
    expect(responses.map((response) => response.statusCode)).toEqual([200, 200, 200]);
    expect(responses[1]!.json()).toEqual(responses[0]!.json());
    await app.close();
    await openApp();
    expect((await send(id, turnId)).json()).toEqual(responses[0]!.json());
    expect((await read(id)).turns).toHaveLength(1);
    expect(reply).toHaveBeenCalledTimes(1);
    expect((await send(id, turnId, 'Different input')).statusCode).toBe(409);
    expect(reply).toHaveBeenCalledTimes(1);
  });

  it('các lượt khác ID trong cùng buổi không xen kẽ khi xử lý đồng thời', async () => {
    const id = await create();
    let started!: () => void;
    let finish!: (value: string) => void;
    const entered = new Promise<void>((resolve) => { started = resolve; });
    reply.mockImplementationOnce(() => { started(); return new Promise((resolve) => { finish = (text) => resolve({ text }); }); });
    const first = send(id, randomUUID(), 'First');
    // inject là thenable; khởi chạy trước khi chờ provider.
    const firstResult = Promise.resolve(first);
    await entered;
    const secondResult = Promise.resolve(send(id, randomUUID(), 'Second'));
    finish('First answer');
    await Promise.all([firstResult, secondResult]);
    expect((await read(id)).turns.map((turn) => turn.input)).toEqual(['First', 'Second']);
  });

  it('nhiều lượt chờ AI cùng lúc không chiếm hết kết nối database', async () => {
    await app.close();
    await openApp({ timeoutMs: 10000 });
    const sessions = [await create(), await create(), await create(), await create(), await create()];
    let calls = 0;
    let open!: () => void;
    const gate = new Promise<void>((resolve) => { open = resolve; });
    reply.mockImplementation(async (messages, signal, systemPrompt) => { calls++; await gate; return fakeConversationProvider.reply(messages, signal, systemPrompt); });
    const pending = sessions.map((id) => Promise.resolve(send(id)));
    await vi.waitFor(() => expect(calls).toBe(3));
    // Pool có 5 kết nối: nếu cả 5 lượt cùng giữ kết nối thì yêu cầu đọc sẽ hết giờ chờ.
    expect((await app.inject({ url: '/conversations', headers: headers() })).statusCode).toBe(200);
    expect(calls).toBe(3);
    open();
    expect((await Promise.all(pending)).map((response) => response.json().status)).toEqual(Array(5).fill('replied'));
    expect(calls).toBe(5);
  });

  it('lưu lỗi để tải lại, thử lại cùng ID phục hồi mà không tạo lượt mới', async () => {
    const id = await create();
    const turnId = randomUUID();
    reply.mockRejectedValueOnce(new ProviderError('rejected'));
    expect((await send(id, turnId)).json().status).toBe('failed');
    await app.close();
    await openApp();
    expect((await read(id)).turns[0]!.status).toBe('failed');
    expect((await send(id, turnId)).json().status).toBe('replied');
    expect((await read(id)).turns).toHaveLength(1);
    expect(logs).not.toContain('fake-provider-secret');
  });

  it('provider không trả lời: hết giờ, nhả khóa, lưu unknown và gửi lại không gọi lần hai', async () => {
    const id = await create();
    const turnId = randomUUID();
    let signal: AbortSignal | undefined;
    reply.mockImplementationOnce((_messages, value) => { signal = value; return new Promise(() => {}); });
    expect((await send(id, turnId)).json().status).toBe('unknown');
    expect(signal?.aborted).toBe(true);
    expect((await send(id, turnId)).json().status).toBe('unknown');
    expect(reply).toHaveBeenCalledTimes(1);
    // Buổi không bị khóa: lượt mới (ID mới) vẫn được xử lý.
    expect((await send(id, randomUUID(), 'Next')).json().status).toBe('replied');
    expect((await read(id)).turns.map((turn) => turn.status)).toEqual(['unknown', 'replied']);
  });

  it('phân loại lỗi: rejected cho gửi lại, phản hồi không hợp lệ/lỗi lạ không tự thử lại', async () => {
    const id = await create();
    const rejected = randomUUID();
    reply.mockRejectedValueOnce(new ProviderError('rejected'));
    expect((await send(id, rejected)).json().status).toBe('failed');
    reply.mockRejectedValueOnce(new ProviderError('invalid'));
    expect((await send(id, randomUUID())).json().status).toBe('failed');
    const odd = randomUUID();
    reply.mockRejectedValueOnce(new Error('fake-provider-secret-must-not-be-logged'));
    expect((await send(id, odd)).json().status).toBe('unknown');
    reply.mockResolvedValueOnce({ text: '   ' });
    expect((await send(id, randomUUID())).json().status).toBe('failed');
    reply.mockResolvedValueOnce({ text: 'a'.repeat(2001) });
    expect((await send(id, randomUUID())).json().status).toBe('failed');
    expect(reply).toHaveBeenCalledTimes(5);
    expect((await send(id, odd)).json().status).toBe('unknown');
    expect(reply).toHaveBeenCalledTimes(5);
    expect((await send(id, rejected)).json().status).toBe('replied');
    expect(logs).not.toContain('fake-provider-secret');
  });

  it('lần gọi bị ngắt giữa chừng (giữ chỗ chưa chốt) được coi là unknown, không gọi lại', async () => {
    const id = await create();
    const turnId = randomUUID();
    const owner = (await sql.query<{ user_id: string }>('SELECT user_id FROM conversations WHERE id = $1', [id])).rows[0]!.user_id;
    await sql.query('INSERT INTO llm_usage (user_id, session_id, turn_id, reserved_tokens) VALUES ($1, $2, $3, 500)', [owner, id, turnId]);
    expect((await send(id, turnId)).json().status).toBe('unknown');
    expect(reply).not.toHaveBeenCalled();
    expect((await read(id)).turns).toHaveLength(1);
  });

  it('ngữ cảnh chỉ gồm các lượt đã trả lời của đúng buổi, đúng thứ tự và có giới hạn', async () => {
    const id = await create();
    const other = await create();
    await send(other, randomUUID(), 'Other session secret');
    reply.mockRejectedValueOnce(new ProviderError('rejected'));
    await send(id, randomUUID(), 'Failed turn');
    for (const input of ['One', 'Two', 'Three']) await send(id, randomUUID(), input);
    reply.mockClear();
    await send(id, randomUUID(), 'Four');
    const messages = reply.mock.calls[0]![0];
    expect(messages.filter((message) => message.role === 'user').map((message) => message.content)).toEqual(['One', 'Two', 'Three', 'Four']);
    expect(messages.map((message) => message.role)).toEqual(['user', 'assistant', 'user', 'assistant', 'user', 'assistant', 'user']);
    expect(JSON.stringify(messages)).not.toContain('Other session secret');
    expect(JSON.stringify(messages)).not.toContain('Failed turn');
    await app.close();
    await openApp({ contextTurns: 2 });
    reply.mockClear();
    await send(id, randomUUID(), 'Five');
    expect(reply.mock.calls[0]![0].filter((message) => message.role === 'user').map((message) => message.content)).toEqual(['Three', 'Four', 'Five']);
  });

  it('hạn mức: từ chối trước khi gọi, đúng khi gửi đồng thời và sau khi khởi động lại', async () => {
    await app.close();
    await openApp({ userDailyRequests: 3 });
    const sessions = [await create(), await create(), await create(), await create(), await create()];
    const responses = await Promise.all(sessions.map((id) => send(id, randomUUID(), 'Hello!')));
    expect(responses.filter((response) => response.statusCode === 200)).toHaveLength(3);
    expect(responses.filter((response) => response.statusCode === 429)).toHaveLength(2);
    expect(reply).toHaveBeenCalledTimes(3);
    await app.close();
    await openApp({ userDailyRequests: 3 });
    reply.mockClear();
    expect((await send(sessions[0]!, randomUUID())).statusCode).toBe(429);
    expect(reply).not.toHaveBeenCalled();
    // Lượt bị từ chối không ghi thêm mức dùng.
    const used = await sql.query<{ n: number }>('SELECT count(*)::int AS n FROM llm_usage WHERE session_id = ANY($1)', [sessions]);
    expect(used.rows[0]!.n).toBe(3);
  });

  it('hạn mức token và toàn hệ thống đều chặn; lượt unknown vẫn tính phần giữ chỗ', async () => {
    await app.close();
    await openApp({ userDailyTokens: 500, userDailyRequests: 100 });
    const id = await create();
    reply.mockRejectedValueOnce(new Error('unknown outcome'));
    expect((await send(id, randomUUID())).json().status).toBe('unknown');
    expect((await send(id, randomUUID())).statusCode).toBe(429);
    await app.close();
    await openApp({ globalDailyRequests: 1 });
    expect((await send(id, randomUUID())).statusCode).toBe(429);
  });

  it('ghi chú của người này không lọt vào ngữ cảnh của người khác', async () => {
    const idA = await create();
    const marker = 'chakra132-private-note';
    await saveNote(idA, `My private note: ${marker}.`);
    expect((await send(idA, randomUUID(), 'Hello!')).statusCode).toBe(200);
    expect(reply.mock.calls.at(-1)![2]).toContain(marker);

    const idB = await create(topicIds[0], cookieB);
    const sentB = await app.inject({
      method: 'POST', url: `/conversations/${idB}/turns`,
      headers: { ...headers(), cookie: cookieB }, payload: { turnId: randomUUID(), input: 'Hello!' },
    });
    expect(sentB.statusCode).toBe(200);
    expect(reply).toHaveBeenCalledTimes(2);
    // Ghi chú của A không được gửi kèm lượt của B.
    expect(reply.mock.calls.at(-1)![2]).not.toContain(marker);
  });

  it('chỉ gửi ghi chú cùng chủ đề và không gọi thêm LLM', async () => {
    const coffee = topicIds[0];
    const other = topicIds[1]!;
    await saveNote(await create(coffee), 'Practise coffee sizes and prices.');
    await saveNote(await create(other), 'Talk about weekend hiking plans.');

    const id = await create(coffee);
    expect((await send(id, randomUUID(), 'Hello!')).statusCode).toBe(200);
    // Bộ nhớ chỉ đọc database: mỗi lượt vẫn gọi nhà cung cấp đúng một lần.
    expect(reply).toHaveBeenCalledTimes(1);
    const prompt = reply.mock.calls[0]![2];
    expect(prompt).toContain('Practise coffee sizes and prices.');
    expect(prompt).not.toContain('weekend hiking plans');
  });

  it('PostgreSQL cưỡng chế trạng thái/kết quả, không chỉ dựa vào validation HTTP', async () => {
    const id = await create();
    await expect(sql.query("INSERT INTO conversation_turns (session_id, turn_id, input, status, answer) VALUES ($1, $2, 'Hi', 'replied', NULL)", [id, randomUUID()])).rejects.toMatchObject({ code: '23514' });
    await expect(sql.query("INSERT INTO conversation_turns (session_id, turn_id, input, status, answer) VALUES ($1, $2, 'Hi', 'pending', NULL)", [id, randomUUID()])).rejects.toMatchObject({ code: '23514' });
    await expect(sql.query("INSERT INTO conversation_turns (session_id, turn_id, input, status, answer) VALUES ($1, $2, 'Hi', 'unknown', 'x')", [id, randomUUID()])).rejects.toMatchObject({ code: '23514' });
    await sql.query("INSERT INTO conversation_turns (session_id, turn_id, input, status, answer) VALUES ($1, $2, 'Hi', 'unknown', NULL)", [id, randomUUID()]);
  });

  it('log không chứa nội dung hội thoại, ghi chú, cookie, token hoặc query riêng tư', async () => {
    const id = await create();
    const privateText = 'fake-private-conversation-content';
    const privateNote = 'fake-private-note-content';
    await saveNote(id, privateNote);
    await send(id, randomUUID(), privateText);
    await app.inject({ url: `/conversations/${id}?private=${privateText}`, headers: headers() });
    expect(logs).toContain('request completed');
    expect(logs).not.toContain(privateText);
    expect(logs).not.toContain(privateNote);
    expect(logs).not.toContain(cookieA.split('=')[1]);
  });
});
