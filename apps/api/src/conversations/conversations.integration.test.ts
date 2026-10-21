import { randomBytes, randomUUID } from 'node:crypto';
import { Writable } from 'node:stream';
import type { Pool } from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { conversationSchema, conversationSummarySchema } from '@companion/shared';
import { buildApp } from '../app.js';
import { authConfig } from '../auth/config.js';
import { provisionAccount } from '../auth/accounts.js';
import { tokenHash } from '../auth/service.js';
import { databaseUrl, openDatabase } from '../db/database.js';
import { migrate } from '../db/migrate.js';
import { fakeConversationProvider } from './provider.js';

const base = new URL(databaseUrl(process.env.TEST_DATABASE_URL));
if (!base.pathname.endsWith('_test')) throw new Error('TEST_DATABASE_URL phải có hậu tố _test.');
const name = `chakra_conversation_test_${randomUUID().replaceAll('-', '')}`;
const isolated = new URL(base);
isolated.pathname = `/${name}`;
const origin = 'http://localhost:5173';

describe('buổi hội thoại trên PostgreSQL thật', () => {
  let admin: Pool;
  let database: Pool;
  let app: ReturnType<typeof buildApp>;
  let created = false;
  let cookieA: string;
  let cookieB: string;
  let logs = '';
  const reply = vi.fn(fakeConversationProvider.reply);
  const headers = () => ({ origin, 'content-type': 'application/json', cookie: cookieA });
  const create = async () => {
    const response = await app.inject({ method: 'POST', url: '/conversations', headers: headers(), payload: {} });
    expect(response.statusCode).toBe(201);
    return conversationSummarySchema.parse(response.json()).id;
  };
  const send = (id: string, turnId = randomUUID(), input = 'Hello!') => app.inject({
    method: 'POST', url: `/conversations/${id}/turns`, headers: headers(), payload: { turnId, input },
  });
  const read = async (id: string) => {
    const response = await app.inject({ url: `/conversations/${id}`, headers: headers() });
    expect(response.statusCode).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');
    return conversationSchema.parse(response.json());
  };
  const openApp = async () => {
    const stream = new Writable({ write(chunk, _encoding, done) { logs += chunk.toString(); done(); } });
    app = buildApp({ logger: { stream, serializers: { req: (request) => ({ method: request.method }) },
      redact: ['req.headers.cookie', 'req.headers.authorization', 'res.headers["set-cookie"]'] } },
    await openDatabase(isolated.href), authConfig({ APP_ORIGIN: origin }), { reply });
    await app.ready();
  };

  beforeAll(async () => {
    admin = await openDatabase(base.href);
    await admin.query(`CREATE DATABASE "${name}"`);
    created = true;
    await migrate(isolated.href);
    expect(await migrate(isolated.href)).toHaveLength(0);
    database = await openDatabase(isolated.href);
    const cookies = [];
    for (const username of ['chat_user_a', 'chat_user_b']) {
      const userId = await provisionAccount(database, username, 'fake-chat-testing-password-123');
      const token = randomBytes(32).toString('hex');
      await database.query("INSERT INTO auth_sessions (token_hash, user_id, expires_at) VALUES ($1, $2, CURRENT_TIMESTAMP + interval '1 hour')", [tokenHash(token), userId]);
      cookies.push(`chakra-session=${token}`);
    }
    [cookieA, cookieB] = cookies as [string, string];
  }, 15000);
  beforeEach(async () => { logs = ''; reply.mockReset().mockImplementation(fakeConversationProvider.reply); await openApp(); });
  afterEach(async () => { await app?.close(); });
  afterAll(async () => {
    await database?.end();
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
    expect(listed.json().some((item: { id: string }) => item.id === id)).toBe(true);
    expect((await send(id)).statusCode).toBe(200);
  });

  it('từ chối mọi thao tác thiếu phiên và CSRF', async () => {
    const id = await create();
    for (const url of ['/conversations', `/conversations/${id}`]) {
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
    expect((await app.inject({ url: '/conversations', headers: { cookie: cookieB } })).json()).toEqual([]);
    expect((await app.inject({ method: 'POST', url: '/conversations', headers: headers(), payload: { userId: randomUUID() } })).statusCode).toBe(400);
    expect(reply).not.toHaveBeenCalled();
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
    reply.mockImplementationOnce(() => { started(); return new Promise<string>((resolve) => { finish = resolve; }); });
    const first = send(id, randomUUID(), 'First');
    // inject là thenable; khởi chạy trước khi chờ provider.
    const firstResult = Promise.resolve(first);
    await entered;
    const secondResult = Promise.resolve(send(id, randomUUID(), 'Second'));
    finish('First answer');
    await Promise.all([firstResult, secondResult]);
    expect((await read(id)).turns.map((turn) => turn.input)).toEqual(['First', 'Second']);
  });

  it('lưu lỗi để tải lại, thử lại cùng ID phục hồi mà không tạo lượt mới', async () => {
    const id = await create();
    const turnId = randomUUID();
    reply.mockRejectedValueOnce(new Error('fake-provider-secret-must-not-be-logged'));
    expect((await send(id, turnId)).json().status).toBe('failed');
    await app.close();
    await openApp();
    expect((await read(id)).turns[0]!.status).toBe('failed');
    expect((await send(id, turnId)).json().status).toBe('replied');
    expect((await read(id)).turns).toHaveLength(1);
    expect(logs).not.toContain('fake-provider-secret');
  });

  it('provider không trả lời bị giới hạn thời gian, nhả khóa và cho thử lại', async () => {
    const id = await create();
    const turnId = randomUUID();
    let signal: AbortSignal | undefined;
    reply.mockImplementationOnce((_input, value) => { signal = value; return new Promise<string>(() => {}); });
    expect((await send(id, turnId)).json().status).toBe('failed');
    expect(signal?.aborted).toBe(true);
    expect((await send(id, turnId)).json().status).toBe('replied');
    expect((await read(id)).turns).toHaveLength(1);
  });

  it('PostgreSQL cưỡng chế trạng thái/kết quả, không chỉ dựa vào validation HTTP', async () => {
    const id = await create();
    await expect(database.query("INSERT INTO conversation_turns (session_id, turn_id, input, status, answer) VALUES ($1, $2, 'Hi', 'replied', NULL)", [id, randomUUID()])).rejects.toMatchObject({ code: '23514' });
    await expect(database.query("INSERT INTO conversation_turns (session_id, turn_id, input, status, answer) VALUES ($1, $2, 'Hi', 'pending', NULL)", [id, randomUUID()])).rejects.toMatchObject({ code: '23514' });
  });

  it('log không chứa nội dung hội thoại, cookie, token hoặc query riêng tư', async () => {
    const id = await create();
    const privateText = 'fake-private-conversation-content';
    await send(id, randomUUID(), privateText);
    await app.inject({ url: `/conversations/${id}?private=${privateText}`, headers: headers() });
    expect(logs).toContain('request completed');
    expect(logs).not.toContain(privateText);
    expect(logs).not.toContain(cookieA.split('=')[1]);
  });
});
