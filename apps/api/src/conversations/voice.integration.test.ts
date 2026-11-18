import { randomBytes, randomUUID } from 'node:crypto';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Writable } from 'node:stream';
import type { Pool } from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { conversationSchema, conversationSummarySchema, topicIds, sendTurnResponseSchema } from '@companion/shared';
import { buildApp } from '../app.js';
import { authConfig } from '../auth/config.js';
import { provisionAccount } from '../auth/accounts.js';
import { tokenHash } from '../auth/service.js';
import { databaseUrl, openDatabase, type Database } from '../db/database.js';
import { createAdminPool, migratePrisma } from '../test-database.js';
import { conversationService } from './service.js';
import { llmConfig } from './llm.js';
import { fakeConversationProvider, ProviderError } from './provider.js';
import { createAudioTempStore } from '../stt/temp-store.js';
import { sttConfig } from '../stt/config.js';
import { fakeSttProvider, SttError } from '../stt/provider.js';
import type { Stt } from '../stt/stt.js';

const base = new URL(databaseUrl(process.env.TEST_DATABASE_URL));
if (!base.pathname.endsWith('_test')) throw new Error('TEST_DATABASE_URL phải có hậu tố _test.');
const name = `chakra_voice_test_${randomUUID().replaceAll('-', '')}`;
const isolated = new URL(base);
isolated.pathname = `/${name}`;
const origin = 'http://localhost:5173';
const transcript = 'Hello! I would like to practice speaking English.';

describe('lượt ghi âm trên PostgreSQL thật', () => {
  let admin: Pool;
  let sql: Pool;
  let database: Database;
  let app: ReturnType<typeof buildApp>;
  let tempDir: string;
  let created = false;
  let cookieA: string;
  let cookieB: string;
  let userA: string;
  let logs = '';
  let stt: Stt;
  const reply = vi.fn(fakeConversationProvider.reply);
  const sttTranscribe = vi.fn(fakeSttProvider.transcribe);
  const headers = () => ({ origin, 'content-type': 'application/json', cookie: cookieA });
  const webm = (size = 104) => Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.alloc(Math.max(0, size - 4), 7)]);
  const create = async () => {
    const response = await app.inject({ method: 'POST', url: '/conversations', headers: headers(), payload: { topicId: topicIds[0] } });
    expect(response.statusCode).toBe(201);
    return conversationSummarySchema.parse(response.json()).id;
  };
  const read = async (id: string) => {
    const response = await app.inject({ url: `/conversations/${id}`, headers: headers() });
    expect(response.statusCode).toBe(200);
    return conversationSchema.parse(response.json());
  };
  const send = (id: string, turnId = randomUUID(), input = 'Hello!') => app.inject({
    method: 'POST', url: `/conversations/${id}/turns`, headers: headers(), payload: { turnId, input },
  });
  const upload = (id: string, options: {
    turnId?: string; body?: Buffer; contentType?: string; cookie?: string; origin?: string; seconds?: number;
  } = {}) => app.inject({
    method: 'POST',
    url: `/conversations/${id}/turns/${options.turnId ?? randomUUID()}/audio`,
    headers: {
      origin: options.origin ?? origin,
      'content-type': options.contentType ?? 'audio/webm',
      'x-audio-seconds': String(options.seconds ?? 5),
      cookie: options.cookie ?? cookieA,
    },
    payload: options.body ?? webm(),
  });
  const openApp = async (overrides: Record<string, string> = {}) => {
    const stream = new Writable({ write(chunk, _encoding, done) { logs += chunk.toString(); done(); } });
    stt = {
      provider: { transcribe: sttTranscribe },
      config: sttConfig({ STT_TIMEOUT_MS: '500', STT_MAX_BYTES: '1024', STT_USER_DAILY_REQUESTS: '40', STT_GLOBAL_DAILY_REQUESTS: '200', ...overrides }),
      tempStore: createAudioTempStore(tempDir),
    };
    app = buildApp({ logger: { stream, serializers: { req: (request) => ({ method: request.method }) },
      redact: ['req.headers.cookie', 'req.headers.authorization', 'res.headers["set-cookie"]'] } },
    await openDatabase(isolated.href), authConfig({ APP_ORIGIN: origin }),
    { llm: { provider: { reply, translate: fakeConversationProvider.translate }, config: { ...llmConfig({}), timeoutMs: 500 } }, stt });
    await app.ready();
  };

  beforeAll(async () => {
    admin = createAdminPool(base.href);
    await admin.query(`CREATE DATABASE "${name}"`);
    created = true;
    migratePrisma(isolated.href);
    database = await openDatabase(isolated.href);
    sql = createAdminPool(isolated.href);
    tempDir = await mkdtemp(join(tmpdir(), 'chakra-voice-test-'));
    const cookies: string[] = [];
    const users: string[] = [];
    for (const username of ['voice_user_a', 'voice_user_b']) {
      const userId = await provisionAccount(database, username, 'fake-voice-testing-password-123');
      const token = randomBytes(32).toString('hex');
      await sql.query("INSERT INTO auth_sessions (token_hash, user_id, expires_at) VALUES ($1, $2, CURRENT_TIMESTAMP + interval '1 hour')", [tokenHash(token), userId]);
      cookies.push(`chakra-session=${token}`);
      users.push(userId);
    }
    [cookieA, cookieB] = cookies as [string, string];
    [userA] = users as [string, string];
  }, 20000);
  beforeEach(async () => {
    await sql.query('DELETE FROM conversations');
    await sql.query('DELETE FROM llm_usage');
    logs = '';
    reply.mockReset().mockImplementation(fakeConversationProvider.reply);
    sttTranscribe.mockReset().mockImplementation(fakeSttProvider.transcribe);
    await openApp();
  });
  afterEach(async () => { await app?.close(); });
  afterAll(async () => {
    await database?.$disconnect();
    await sql?.end();
    if (tempDir) await rm(tempDir, { recursive: true, force: true });
    try { if (created) await admin.query(`DROP DATABASE "${name}" WITH (FORCE)`); }
    finally { await admin?.end(); }
  });

  it('ghi âm tạo bản chép lời rồi câu trả lời văn bản, dọn file tạm', async () => {
    const id = await create();
    const response = await upload(id);
    expect(response.statusCode).toBe(200);
    expect(response.headers['cache-control']).toBe('no-store');
    const turn = sendTurnResponseSchema.parse(response.json());
    expect(turn).toMatchObject({ status: 'replied', input: transcript });
    expect(turn.answer).toBeTruthy();
    expect(sttTranscribe).toHaveBeenCalledTimes(1);
    // Nhà cung cấp nhận đường dẫn file tạm, không nhận Buffer trong bộ nhớ.
    expect(sttTranscribe.mock.calls[0]![0]).toMatch(new RegExp(`^${tempDir}/`));
    expect(reply).toHaveBeenCalledTimes(1);
    expect((await read(id)).turns).toEqual([{ turnId: turn.turnId, input: turn.input, status: turn.status, answer: turn.answer, translation: null }]);
    expect(await readdir(tempDir)).toEqual([]);
    // Nội dung học tập, âm thanh và cookie không được ghi log.
    expect(logs).not.toContain(transcript);
    expect(logs).not.toContain(webm().toString('base64'));
    expect(logs).not.toContain(cookieA.split('=')[1]!);
  });

  it('từ chối âm thanh rỗng, giả mạo, quá lớn, sai định dạng và sai quyền trước khi gọi STT', async () => {
    const id = await create();
    expect((await upload(id, { body: Buffer.alloc(0) })).statusCode).toBe(400);
    expect((await upload(id, { body: Buffer.from('not audio') })).statusCode).toBe(400);
    expect((await upload(id, { body: webm(1500) })).statusCode).toBe(413);
    expect((await upload(id, { contentType: 'audio/wav' })).statusCode).toBe(415);
    expect((await upload(id, { seconds: 0 })).statusCode).toBe(400);
    expect((await upload(id, { seconds: 121 })).statusCode).toBe(400);
    expect((await app.inject({ method: 'POST', url: `/conversations/${id}/turns/${randomUUID()}/audio`,
      headers: { origin, 'content-type': 'audio/webm', cookie: cookieA }, payload: webm() })).statusCode).toBe(400);
    expect((await app.inject({ method: 'POST', url: `/conversations/${id}/turns/invalid/audio`, headers: { origin, 'content-type': 'audio/webm', cookie: cookieA }, payload: webm() })).statusCode).toBe(400);
    expect((await app.inject({ method: 'POST', url: `/conversations/${id}/turns/${randomUUID()}/audio`, headers: { origin, 'content-type': 'audio/webm', cookie: cookieA }, payload: Buffer.from('not audio') })).statusCode).toBe(400);
    expect((await upload(id, { cookie: '' })).statusCode).toBe(401);
    expect((await upload(id, { origin: 'https://attacker.example' })).statusCode).toBe(403);
    expect((await upload(id, { cookie: cookieB })).statusCode).toBe(404);
    expect(sttTranscribe).not.toHaveBeenCalled();
    expect(reply).not.toHaveBeenCalled();
    expect(await readdir(tempDir)).toEqual([]);
  });

  it('nhận ba định dạng MediaRecorder, kể cả khi Content-Type có codecs', async () => {
    const id = await create();
    for (const [contentType, body] of [
      ['audio/webm;codecs=opus', webm()],
      ['audio/ogg', Buffer.concat([Buffer.from('OggS'), Buffer.alloc(100, 1)])],
      ['audio/mp4', Buffer.concat([Buffer.from('0000'), Buffer.from('ftyp'), Buffer.alloc(100, 1)])],
    ] as const) {
      expect((await upload(id, { contentType, body })).statusCode).toBe(200);
    }
    expect(sttTranscribe).toHaveBeenCalledTimes(3);
    expect((await read(id)).turns).toHaveLength(3);
  });

  it('gửi lại cùng lượt không gọi STT/LLM lần hai và không tạo lượt trùng', async () => {
    const id = await create();
    const turnId = randomUUID();
    const [first, second] = await Promise.all([upload(id, { turnId }), upload(id, { turnId })]);
    expect([first.statusCode, second.statusCode]).toEqual([200, 200]);
    expect(second.json()).toEqual(first.json());
    expect(sttTranscribe).toHaveBeenCalledTimes(1);
    expect(reply).toHaveBeenCalledTimes(1);
    expect((await upload(id, { turnId })).json()).toEqual(first.json());
    expect(sttTranscribe).toHaveBeenCalledTimes(1);
    expect((await read(id)).turns).toHaveLength(1);
  });

  it('LLM lỗi sau STT vẫn giữ bản chép lời và không chạy lại STT', async () => {
    const id = await create();
    const turnId = randomUUID();
    reply.mockRejectedValueOnce(new ProviderError('rejected'));
    const response = await upload(id, { turnId });
    expect(response.statusCode).toBe(200);
    expect(sendTurnResponseSchema.parse(response.json())).toMatchObject({ status: 'failed', input: transcript, answer: null });
    expect(sttTranscribe).toHaveBeenCalledTimes(1);
    expect((await read(id)).turns[0]!.input).toBe(transcript);

    // Gửi lại bản ghi cùng lượt không gọi lại STT (chỉ trả trạng thái đã lưu).
    expect((await upload(id, { turnId })).json().status).toBe('failed');
    expect(sttTranscribe).toHaveBeenCalledTimes(1);
    // Thử lại câu trả lời bằng văn bản, đúng bản chép lời và đúng ID lượt: chỉ gọi LLM.
    const retried = await send(id, turnId, transcript);
    expect(retried.json().status).toBe('replied');
    expect(sttTranscribe).toHaveBeenCalledTimes(1);
    expect(reply).toHaveBeenCalledTimes(2);
    expect((await read(id)).turns).toHaveLength(1);
  });

  it('STT bị từ chối rõ ràng cho thử lại; phản hồi không dùng được thì không gọi lại', async () => {
    const id = await create();
    const rejected = randomUUID();
    sttTranscribe.mockRejectedValueOnce(new SttError('rejected', 400));
    expect((await upload(id, { turnId: rejected })).statusCode).toBe(422);
    expect(await readdir(tempDir)).toEqual([]);
    expect((await read(id)).turns).toEqual([]);
    expect((await upload(id, { turnId: rejected })).statusCode).toBe(200);
    expect(sttTranscribe).toHaveBeenCalledTimes(2);

    const invalid = randomUUID();
    sttTranscribe.mockRejectedValueOnce(new SttError('invalid'));
    expect((await upload(id, { turnId: invalid })).statusCode).toBe(502);
    expect(await readdir(tempDir)).toEqual([]);
    expect((await read(id)).turns).toHaveLength(1);
    expect((await upload(id, { turnId: invalid })).statusCode).toBe(409);
    expect(sttTranscribe).toHaveBeenCalledTimes(3);
  });

  it('không có lời nói trả 422 nhưng không gọi lại STT cho lượt đã tính phí', async () => {
    const id = await create();
    const turnId = randomUUID();
    sttTranscribe.mockRejectedValueOnce(new SttError('empty'));
    expect((await upload(id, { turnId })).statusCode).toBe(422);
    expect(await readdir(tempDir)).toEqual([]);
    expect((await read(id)).turns).toEqual([]);
    expect((await upload(id, { turnId })).statusCode).toBe(409);
    expect(sttTranscribe).toHaveBeenCalledTimes(1);
  });

  it('yêu cầu đã bị hủy trước khi giữ chỗ thì không gọi STT và cho gửi lại', async () => {
    const id = await create();
    const turnId = randomUUID();
    const service = conversationService(database, app.log, { llm: { provider: { reply, translate: fakeConversationProvider.translate }, config: { ...llmConfig({}), timeoutMs: 500 } }, stt });
    const controller = new AbortController();
    controller.abort();
    await expect(service.transcribe(userA, id, { turnId, audio: webm(), mimeType: 'audio/webm' }, controller.signal)).rejects.toMatchObject({ statusCode: 503 });
    expect(sttTranscribe).not.toHaveBeenCalled();
    expect((await sql.query('SELECT 1 FROM stt_usage WHERE session_id = $1 AND turn_id = $2', [id, turnId])).rowCount).toBe(0);
    expect((await upload(id, { turnId })).statusCode).toBe(200);
  });

  it('Gemini giới hạn tần suất trả 429 và cho thử lại', async () => {
    const id = await create();
    const turnId = randomUUID();
    sttTranscribe.mockRejectedValueOnce(new SttError('rejected', 429));
    expect((await upload(id, { turnId })).statusCode).toBe(429);
    expect((await read(id)).turns).toEqual([]);
    expect((await upload(id, { turnId })).statusCode).toBe(200);
    expect(sttTranscribe).toHaveBeenCalledTimes(2);
    expect((await read(id)).turns).toHaveLength(1);
  });

  it('hết giờ STT là chưa xác định, không tự gọi lại và vẫn dọn file', async () => {
    const id = await create();
    const turnId = randomUUID();
    const sttMock = vi.fn(() => new Promise<string>(() => {}));
    const service = conversationService(database, app.log, { llm: { provider: { reply, translate: fakeConversationProvider.translate }, config: { ...llmConfig({}), timeoutMs: 500 } },
      stt: { ...stt!, config: { ...stt!.config, timeoutMs: 200 }, provider: { transcribe: sttMock } } });
    await expect(service.transcribe(userA, id, { turnId, audio: webm(), mimeType: 'audio/webm' })).rejects.toMatchObject({ statusCode: 502 });
    expect(sttMock).toHaveBeenCalledTimes(1);
    expect(await readdir(tempDir)).toEqual([]);
    const usage = await sql.query<{ status: string }>('SELECT status FROM stt_usage WHERE session_id = $1 AND turn_id = $2', [id, turnId]);
    expect(usage.rows[0]!.status).toBe('unknown');
  });

  it('hủy khi đang chờ STT dọn file tạm và không cho gửi lại lượt đó', async () => {
    const id = await create();
    const turnId = randomUUID();
    let started!: () => void;
    const entered = new Promise<void>((resolve) => { started = resolve; });
    const hanging = vi.fn((_file: string, _mime: string, signal: AbortSignal) => new Promise<string>((_resolve, reject) => {
      started();
      signal.addEventListener('abort', () => reject(new Error('cancelled')));
    }));
    const service = conversationService(database, app.log, { llm: { provider: { reply, translate: fakeConversationProvider.translate }, config: { ...llmConfig({}), timeoutMs: 500 } }, stt: { ...stt!, provider: { transcribe: hanging } } });
    const controller = new AbortController();
    const pending = service.transcribe(userA, id, { turnId, audio: webm(), mimeType: 'audio/webm' }, controller.signal);
    await entered;
    controller.abort();
    await expect(pending).rejects.toMatchObject({ statusCode: 502 });
    expect(await readdir(tempDir)).toEqual([]);
    const usage = await sql.query<{ status: string }>('SELECT status FROM stt_usage WHERE session_id = $1 AND turn_id = $2', [id, turnId]);
    expect(usage.rows[0]!.status).toBe('unknown');
    expect((await upload(id, { turnId })).statusCode).toBe(409);
  });

  it('hạn mức STT chặn trước khi gọi nhà cung cấp', async () => {
    await app.close();
    await openApp({ STT_USER_DAILY_REQUESTS: '1' });
    const id = await create();
    expect((await upload(id)).statusCode).toBe(200);
    expect((await upload(id)).statusCode).toBe(429);
    expect(sttTranscribe).toHaveBeenCalledTimes(1);
    const used = await sql.query<{ n: number }>('SELECT count(*)::int AS n FROM stt_usage');
    expect(used.rows[0]!.n).toBe(1);
  });

  it('lượt transcribed còn sót sau sự cố chỉ gọi LLM, không gọi lại STT', async () => {
    const id = await create();
    const turnId = randomUUID();
    await sql.query(
      "INSERT INTO conversation_turns (session_id, turn_id, input, status, answer) VALUES ($1, $2, $3, 'transcribed', NULL)",
      [id, turnId, transcript]);
    await sql.query(
      "INSERT INTO stt_usage (user_id, session_id, turn_id, bytes, status) VALUES ($1, $2, $3, 100, 'done')",
      [userA, id, turnId]);
    expect((await read(id)).turns[0]!.status).toBe('transcribed');
    const response = await upload(id, { turnId });
    expect(response.statusCode).toBe(200);
    expect(sendTurnResponseSchema.parse(response.json())).toMatchObject({ status: 'replied', input: transcript });
    expect(sttTranscribe).not.toHaveBeenCalled();
    expect(reply).toHaveBeenCalledTimes(1);
  });

  it('PostgreSQL cưỡng chế trạng thái transcribed và bảng stt_usage', async () => {
    const id = await create();
    const turnId = randomUUID();
    await expect(sql.query(
      "INSERT INTO conversation_turns (session_id, turn_id, input, status, answer) VALUES ($1, $2, 'Hi', 'transcribed', 'x')",
      [id, turnId])).rejects.toMatchObject({ code: '23514' });
    await sql.query(
      "INSERT INTO conversation_turns (session_id, turn_id, input, status, answer) VALUES ($1, $2, 'Hi', 'transcribed', NULL)", [id, turnId]);
    await expect(sql.query(
      "INSERT INTO stt_usage (user_id, session_id, turn_id, bytes, status) VALUES ($1, $2, $3, 100, 'pending')",
      [userA, id, randomUUID()])).rejects.toMatchObject({ code: '23514' });
    await expect(sql.query(
      "INSERT INTO stt_usage (user_id, session_id, turn_id, bytes, status) VALUES ($1, $2, $3, 0, 'reserved')",
      [userA, id, randomUUID()])).rejects.toMatchObject({ code: '23514' });
    await sql.query(
      "INSERT INTO stt_usage (user_id, session_id, turn_id, bytes, status) VALUES ($1, $2, $3, 100, 'reserved')", [userA, id, turnId]);
    await expect(sql.query(
      "INSERT INTO stt_usage (user_id, session_id, turn_id, bytes, status) VALUES ($1, $2, $3, 100, 'reserved')", [userA, id, turnId]))
      .rejects.toMatchObject({ code: '23505' });
  });

  it('log không chứa bản chép lời, âm thanh, cookie hoặc thông điệp nhà cung cấp', async () => {
    const id = await create();
    await upload(id);
    sttTranscribe.mockRejectedValueOnce(new Error('secret-stt-provider-message'));
    await upload(id);
    expect(logs).not.toContain(transcript);
    expect(logs).not.toContain('secret-stt-provider-message');
    expect(logs).not.toContain(cookieA.split('=')[1]!);
    expect(await readdir(tempDir)).toEqual([]);
  });
});
