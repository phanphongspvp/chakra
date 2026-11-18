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
import { fakeConversationProvider } from './provider.js';
import { createAudioTempStore } from '../stt/temp-store.js';
import { sttConfig } from '../stt/config.js';
import { fakeSttProvider } from '../stt/provider.js';
import type { Stt } from '../stt/stt.js';
import type { Tts } from '../tts/tts.js';
import { ttsConfig } from '../tts/config.js';
import { fakeTtsProvider, TtsError } from '../tts/provider.js';
import { createSpeechStore } from '../tts/storage.js';
import { toneWav } from '../tts/wav.js';

const base = new URL(databaseUrl(process.env.TEST_DATABASE_URL));
if (!base.pathname.endsWith('_test')) throw new Error('TEST_DATABASE_URL phải có hậu tố _test.');
const name = `chakra_speech_test_${randomUUID().replaceAll('-', '')}`;
const isolated = new URL(base);
isolated.pathname = `/${name}`;
const origin = 'http://localhost:5173';
const transcript = 'Hello! I would like to practice speaking English.';

describe('giọng nói cho câu trả lời trên PostgreSQL thật', () => {
  let admin: Pool;
  let sql: Pool;
  let database: Database;
  let app: ReturnType<typeof buildApp>;
  let uploadDir: string;
  let speechDir: string;
  let created = false;
  let cookieA: string;
  let cookieB: string;
  let userA: string;
  let logs = '';
  let speech: Tts;
  let stt: Stt;
  const reply = vi.fn(fakeConversationProvider.reply);
  const sttTranscribe = vi.fn(fakeSttProvider.transcribe);
  const synthesize = vi.fn(fakeTtsProvider.synthesize);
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
  const record = async (id: string, turnId = randomUUID()) => {
    const response = await app.inject({
      method: 'POST', url: `/conversations/${id}/turns/${turnId}/audio`,
      headers: { origin, 'content-type': 'audio/webm', 'x-audio-seconds': '5', cookie: cookieA }, payload: webm(),
    });
    expect(response.statusCode).toBe(200);
    return { turnId, turn: sendTurnResponseSchema.parse(response.json()) };
  };
  const speak = (id: string, turnId: string, options: { cookie?: string; origin?: string } = {}) => app.inject({
    method: 'POST', url: `/conversations/${id}/turns/${turnId}/speech`,
    headers: { origin: options.origin ?? origin, 'content-type': 'application/json', cookie: options.cookie ?? cookieA },
    payload: {},
  });
  const openApp = async (overrides: { tts?: Record<string, string> } = {}) => {
    const stream = new Writable({ write(chunk, _encoding, done) { logs += chunk.toString(); done(); } });
    stt = {
      provider: { transcribe: sttTranscribe },
      config: sttConfig({ STT_TIMEOUT_MS: '500', STT_MAX_BYTES: '1024', STT_USER_DAILY_REQUESTS: '40', STT_GLOBAL_DAILY_REQUESTS: '200' }),
      tempStore: createAudioTempStore(uploadDir),
    };
    speech = {
      provider: { synthesize },
      config: ttsConfig({
        TTS_TIMEOUT_MS: '500', TTS_MAX_CHARS: '400', TTS_USER_DAILY_REQUESTS: '40', TTS_GLOBAL_DAILY_REQUESTS: '200', ...overrides.tts,
      }),
      store: createSpeechStore(speechDir, 24 * 60 * 60 * 1000),
    };
    app = buildApp({ logger: { stream, serializers: { req: (request) => ({ method: request.method }) },
      redact: ['req.headers.cookie', 'req.headers.authorization', 'res.headers["set-cookie"]'] } },
    await openDatabase(isolated.href), authConfig({ APP_ORIGIN: origin }),
    { llm: { provider: { reply, translate: fakeConversationProvider.translate }, config: { ...llmConfig({}), timeoutMs: 500 } }, stt, tts: speech });
    await app.ready();
  };

  beforeAll(async () => {
    admin = createAdminPool(base.href);
    await admin.query(`CREATE DATABASE "${name}"`);
    created = true;
    migratePrisma(isolated.href);
    database = await openDatabase(isolated.href);
    sql = createAdminPool(isolated.href);
    uploadDir = await mkdtemp(join(tmpdir(), 'chakra-speech-upload-test-'));
    speechDir = await mkdtemp(join(tmpdir(), 'chakra-speech-output-test-'));
    const cookies: string[] = [];
    const users: string[] = [];
    for (const username of ['speech_user_a', 'speech_user_b']) {
      const userId = await provisionAccount(database, username, 'fake-speech-testing-password-123');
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
    await sql.query('DELETE FROM stt_usage');
    for (const dir of [uploadDir, speechDir]) {
      for (const fileName of await readdir(dir)) await rm(join(dir, fileName), { force: true });
    }
    logs = '';
    reply.mockReset().mockImplementation(fakeConversationProvider.reply);
    sttTranscribe.mockReset().mockImplementation(fakeSttProvider.transcribe);
    synthesize.mockReset().mockImplementation(fakeTtsProvider.synthesize);
    await openApp();
  });
  afterEach(async () => { await app?.close(); });
  afterAll(async () => {
    await database?.$disconnect();
    await sql?.end();
    for (const dir of [uploadDir, speechDir]) if (dir) await rm(dir, { recursive: true, force: true });
    try { if (created) await admin.query(`DROP DATABASE "${name}" WITH (FORCE)`); }
    finally { await admin?.end(); }
  });

  it('ba lượt STT → LLM → TTS tạo âm thanh phát được cho từng câu trả lời', async () => {
    const id = await create();
    const turns: string[] = [];
    for (let index = 0; index < 3; index++) {
      const recorded = await record(id);
      expect(recorded.turn.status).toBe('replied');
      turns.push(recorded.turnId);
    }
    const answers: string[] = [];
    for (const turnId of turns) {
      const response = await speak(id, turnId);
      expect(response.statusCode).toBe(200);
      expect(response.headers['content-type']).toBe('audio/wav');
      expect(response.headers['x-speech-cache']).toBe('miss');
      expect(response.rawPayload.subarray(0, 4).toString('latin1')).toBe('RIFF');
      expect(response.rawPayload.length).toBeGreaterThan(44);
      answers.push(response.rawPayload.toString('base64'));
    }
    expect(answers).toHaveLength(3);
    // Ba lượt, ba lần tạo giọng nói; không tạo lượt hay gọi STT/LLM lần hai.
    expect(new Set(turns).size).toBe(3);
    expect(sttTranscribe).toHaveBeenCalledTimes(3);
    expect(reply).toHaveBeenCalledTimes(3);
    expect(synthesize).toHaveBeenCalledTimes(3);
    expect((await read(id)).turns).toHaveLength(3);
    expect((await readdir(uploadDir))).toEqual([]);
  });

  it('phát lại dùng âm thanh đã lưu, không gọi nhà cung cấp lần hai', async () => {
    const id = await create();
    const { turnId } = await record(id);
    const first = await speak(id, turnId);
    expect(first.statusCode).toBe(200);
    const second = await speak(id, turnId);
    expect(second.statusCode).toBe(200);
    expect(second.headers['x-speech-cache']).toBe('hit');
    expect(second.rawPayload).toEqual(first.rawPayload);
    expect(synthesize).toHaveBeenCalledTimes(1);
    expect(await readdir(speechDir)).toHaveLength(1);
  });

  it('chặn người lạ, người chưa đăng nhập, sai origin và lượt không hợp lệ', async () => {
    const id = await create();
    const { turnId } = await record(id);
    expect((await speak(id, turnId, { cookie: '' })).statusCode).toBe(401);
    expect((await speak(id, turnId, { origin: 'https://attacker.example' })).statusCode).toBe(403);
    expect((await speak(id, turnId, { cookie: cookieB })).statusCode).toBe(404);
    expect((await speak(randomUUID(), turnId)).statusCode).toBe(404);
    expect((await speak(id, randomUUID())).statusCode).toBe(404);
    expect((await app.inject({ method: 'POST', url: `/conversations/${id}/turns/invalid/speech`,
      headers: headers(), payload: {} })).statusCode).toBe(400);
    // Body phải là JSON rỗng đúng hợp đồng.
    expect((await app.inject({ method: 'POST', url: `/conversations/${id}/turns/${turnId}/speech`,
      headers: headers(), payload: { extra: true } })).statusCode).toBe(400);
    expect(synthesize).not.toHaveBeenCalled();
  });

  it('lượt chưa có câu trả lời không tạo giọng nói', async () => {
    const id = await create();
    const turnId = randomUUID();
    await sql.query(
      "INSERT INTO conversation_turns (session_id, turn_id, input, status, answer) VALUES ($1, $2, $3, 'failed', NULL)",
      [id, turnId, 'Hello']);
    expect((await speak(id, turnId)).statusCode).toBe(409);
    expect(synthesize).not.toHaveBeenCalled();
  });

  it('TTS bị từ chối rõ ràng vẫn giữ văn bản và cho thử lại', async () => {
    const id = await create();
    const { turnId, turn } = await record(id);
    synthesize.mockRejectedValueOnce(new TtsError('rejected', 400));
    const failed = await speak(id, turnId);
    expect(failed.statusCode).toBe(502);
    // Câu trả lời văn bản không bị mất và không tạo lượt mới.
    expect((await read(id)).turns).toEqual([{ turnId: turn.turnId, input: turn.input, status: turn.status, answer: turn.answer, translation: null }]);
    // Bị từ chối rõ ràng: lần sau được gọi lại.
    expect((await speak(id, turnId)).statusCode).toBe(200);
    expect(synthesize).toHaveBeenCalledTimes(2);
  });

  it('Gemini giới hạn tần suất trả 429 và cho thử lại', async () => {
    const id = await create();
    const { turnId } = await record(id);
    synthesize.mockRejectedValueOnce(new TtsError('rejected', 429));
    expect((await speak(id, turnId)).statusCode).toBe(429);
    expect((await speak(id, turnId)).statusCode).toBe(200);
    expect(synthesize).toHaveBeenCalledTimes(2);
  });

  it('hết giờ là chưa xác định: không tự gọi lại và vẫn đọc được văn bản', async () => {
    const id = await create();
    const { turnId, turn } = await record(id);
    await app.close();
    await openApp({ tts: { TTS_TIMEOUT_MS: '100' } });
    synthesize.mockImplementationOnce(() => new Promise<Buffer>(() => {}));
    expect((await speak(id, turnId)).statusCode).toBe(502);
    const usage = await sql.query<{ status: string }>('SELECT status FROM tts_usage WHERE session_id = $1 AND turn_id = $2', [id, turnId]);
    expect(usage.rows[0]!.status).toBe('unknown');
    // Gọi lại cùng lượt không gọi nhà cung cấp lần hai để tránh tính phí trùng.
    const again = await speak(id, turnId);
    expect(again.statusCode).toBe(502);
    expect(synthesize).toHaveBeenCalledTimes(1);
    expect((await read(id)).turns).toEqual([{ turnId: turn.turnId, input: turn.input, status: turn.status, answer: turn.answer, translation: null }]);
    expect(await readdir(speechDir)).toEqual([]);
  });

  it('không chạy lại STT/LLM và không tạo lượt trùng khi tạo giọng nói', async () => {
    const id = await create();
    const { turnId } = await record(id);
    await speak(id, turnId);
    await speak(id, turnId);
    expect(sttTranscribe).toHaveBeenCalledTimes(1);
    expect(reply).toHaveBeenCalledTimes(1);
    expect((await read(id)).turns).toHaveLength(1);
    expect((await sql.query('SELECT 1 FROM stt_usage')).rowCount).toBe(1);
  });

  it('hạn mức TTS chặn trước khi gọi nhà cung cấp', async () => {
    const id = await create();
    const first = await record(id);
    const second = await record(id);
    await app.close();
    await openApp({ tts: { TTS_USER_DAILY_REQUESTS: '1' } });
    expect((await speak(id, first.turnId)).statusCode).toBe(200);
    expect((await speak(id, second.turnId)).statusCode).toBe(429);
    expect(synthesize).toHaveBeenCalledTimes(1);
    const used = await sql.query<{ n: number }>('SELECT count(*)::int AS n FROM tts_usage');
    expect(used.rows[0]!.n).toBe(1);
  });

  it('âm thanh quá hạn giữ bị dọn và được tạo lại khi người dùng bấm Phát', async () => {
    const id = await create();
    const { turnId } = await record(id);
    expect((await speak(id, turnId)).statusCode).toBe(200);
    await sql.query("UPDATE tts_usage SET expires_at = CURRENT_TIMESTAMP - interval '1 minute' WHERE session_id = $1", [id]);
    // File quá hạn bị quét khỏi đĩa.
    expect(await speech!.store.sweep(Date.now() + 25 * 60 * 60 * 1000)).toBe(1);
    const again = await speak(id, turnId);
    expect(again.statusCode).toBe(200);
    expect(again.headers['x-speech-cache']).toBe('miss');
    expect(synthesize).toHaveBeenCalledTimes(2);
    expect(await readdir(speechDir)).toHaveLength(1);
  });

  it('file bị mất trước hạn trả 410 rồi cho tạo lại, không đụng STT/LLM', async () => {
    const id = await create();
    const { turnId } = await record(id);
    expect((await speak(id, turnId)).statusCode).toBe(200);
    for (const fileName of await readdir(speechDir)) await speech!.store.remove(fileName);
    expect((await speak(id, turnId)).statusCode).toBe(410);
    expect((await speak(id, turnId)).statusCode).toBe(200);
    expect(synthesize).toHaveBeenCalledTimes(2);
    expect(sttTranscribe).toHaveBeenCalledTimes(1);
    expect(reply).toHaveBeenCalledTimes(1);
  });

  it('không ghi nội dung học tập, âm thanh, cookie hay khóa vào log', async () => {
    const id = await create();
    const { turnId } = await record(id);
    await speak(id, turnId);
    synthesize.mockRejectedValueOnce(new Error('secret-tts-provider-message'));
    const { turnId: secondTurn } = await record(id);
    await speak(id, secondTurn);
    expect(logs).not.toContain(transcript);
    expect(logs).not.toContain('secret-tts-provider-message');
    expect(logs).not.toContain(cookieA.split('=')[1]!);
    expect(logs).not.toContain(webm().toString('base64'));
  });

  it('PostgreSQL cưỡng chế trạng thái và hạn giữ của tts_usage', async () => {
    const id = await create();
    const turnId = randomUUID();
    await expect(sql.query(
      "INSERT INTO tts_usage (user_id, session_id, turn_id, characters, status) VALUES ($1, $2, $3, 10, 'done')",
      [userA, id, turnId])).rejects.toMatchObject({ code: '23514' });
    await expect(sql.query(
      "INSERT INTO tts_usage (user_id, session_id, turn_id, characters, status) VALUES ($1, $2, $3, 0, 'failed')",
      [userA, id, turnId])).rejects.toMatchObject({ code: '23514' });
    await sql.query(
      "INSERT INTO tts_usage (user_id, session_id, turn_id, characters, status) VALUES ($1, $2, $3, 10, 'failed')",
      [userA, id, turnId]);
    await expect(sql.query(
      "INSERT INTO tts_usage (user_id, session_id, turn_id, characters, status) VALUES ($1, $2, $3, 10, 'failed')",
      [userA, id, turnId])).rejects.toMatchObject({ code: '23505' });
  });

  it('dịch vụ từ chối lượt của người khác trước khi gọi nhà cung cấp', async () => {
    const id = await create();
    const { turnId } = await record(id);
    const service = conversationService(database, app.log,
      { llm: { provider: { reply, translate: fakeConversationProvider.translate }, config: { ...llmConfig({}), timeoutMs: 500 } }, stt, tts: speech });
    await expect(service.speech(userA, id, turnId, undefined)).resolves.toMatchObject({ cached: false });
    const other = await provisionAccount(database, 'speech_user_c', 'fake-speech-testing-password-456');
    await expect(service.speech(other, id, randomUUID())).rejects.toMatchObject({ statusCode: 404 });
    expect(synthesize).toHaveBeenCalledTimes(1);
  });

  it('phản hồi không dùng được là chưa xác định: không gọi lại', async () => {
    const id = await create();
    const { turnId, turn } = await record(id);
    synthesize.mockRejectedValueOnce(new TtsError('invalid'));
    expect((await speak(id, turnId)).statusCode).toBe(502);
    const usage = await sql.query<{ status: string }>('SELECT status FROM tts_usage WHERE session_id = $1 AND turn_id = $2', [id, turnId]);
    expect(usage.rows[0]!.status).toBe('unknown');
    // Đã xử lý nhưng không dùng được: có thể đã tính phí nên không gọi lại.
    expect((await speak(id, turnId)).statusCode).toBe(502);
    expect(synthesize).toHaveBeenCalledTimes(1);
    expect((await read(id)).turns).toEqual([{ turnId: turn.turnId, input: turn.input, status: turn.status, answer: turn.answer, translation: null }]);
  });

  it('âm thanh không phải WAV là chưa xác định: không gọi lại', async () => {
    const id = await create();
    const { turnId } = await record(id);
    synthesize.mockResolvedValueOnce(Buffer.from('not-a-wav'));
    expect((await speak(id, turnId)).statusCode).toBe(502);
    const usage = await sql.query<{ status: string }>('SELECT status FROM tts_usage WHERE session_id = $1 AND turn_id = $2', [id, turnId]);
    expect(usage.rows[0]!.status).toBe('unknown');
    expect((await speak(id, turnId)).statusCode).toBe(502);
    expect(synthesize).toHaveBeenCalledTimes(1);
  });

  it('thử lại sau khi bị từ chối vẫn tốn một suất hạn mức', async () => {
    const id = await create();
    const first = await record(id);
    const second = await record(id);
    await app.close();
    await openApp({ tts: { TTS_USER_DAILY_REQUESTS: '2' } });
    synthesize.mockRejectedValueOnce(new TtsError('rejected', 400));
    expect((await speak(id, first.turnId)).statusCode).toBe(502);
    expect((await speak(id, first.turnId)).statusCode).toBe(200);
    // Hai lần gọi cho lượt đầu đã dùng hết hạn mức 2 lượt/ngày.
    expect((await speak(id, second.turnId)).statusCode).toBe(429);
    expect(synthesize).toHaveBeenCalledTimes(2);
  });

  it('giữ chỗ quá cũ được coi là tiến trình đã dừng và cho tạo lại', async () => {
    const id = await create();
    const { turnId } = await record(id);
    await sql.query(
      `INSERT INTO tts_usage (user_id, session_id, turn_id, characters, status, reserved_at)
       VALUES ($1, $2, $3, 10, 'reserved', CURRENT_TIMESTAMP - interval '5 minutes')`, [userA, id, turnId]);
    expect((await speak(id, turnId)).statusCode).toBe(200);
    expect(synthesize).toHaveBeenCalledTimes(1);
  });

  it('giữ chỗ mới vẫn báo đang xử lý thay vì gọi lại', async () => {
    const id = await create();
    const { turnId } = await record(id);
    await sql.query(
      "INSERT INTO tts_usage (user_id, session_id, turn_id, characters, status) VALUES ($1, $2, $3, 10, 'reserved')",
      [userA, id, turnId]);
    expect((await speak(id, turnId)).statusCode).toBe(409);
    expect(synthesize).not.toHaveBeenCalled();
  });

  it('trình duyệt đóng kết nối giữa chừng vẫn hoàn tất và lưu âm thanh', async () => {
    const id = await create();
    const { turnId } = await record(id);
    const controller = new AbortController();
    synthesize.mockImplementationOnce(async () => {
      controller.abort();
      return toneWav(0.2);
    });
    const service = conversationService(database, app.log,
      { llm: { provider: { reply, translate: fakeConversationProvider.translate }, config: { ...llmConfig({}), timeoutMs: 500 } }, stt, tts: speech });
    await expect(service.speech(userA, id, turnId, controller.signal)).resolves.toMatchObject({ cached: false });
    const usage = await sql.query<{ status: string }>('SELECT status FROM tts_usage WHERE session_id = $1 AND turn_id = $2', [id, turnId]);
    expect(usage.rows[0]!.status).toBe('done');
  });

  it('yêu cầu đã bị hủy trước khi giữ chỗ không gọi nhà cung cấp', async () => {
    const id = await create();
    const { turnId } = await record(id);
    const service = conversationService(database, app.log,
      { llm: { provider: { reply, translate: fakeConversationProvider.translate }, config: { ...llmConfig({}), timeoutMs: 500 } }, stt, tts: speech });
    await expect(service.speech(userA, id, turnId, AbortSignal.abort())).rejects.toMatchObject({ statusCode: 503 });
    expect(synthesize).not.toHaveBeenCalled();
  });

  it('hai yêu cầu đồng thời cùng lượt chỉ gọi nhà cung cấp một lần', async () => {
    const id = await create();
    const { turnId } = await record(id);
    let release!: (wav: Buffer) => void;
    synthesize.mockImplementationOnce(() => new Promise<Buffer>((resolve) => { release = resolve; }));
    const first = speak(id, turnId);
    await vi.waitFor(() => expect(synthesize).toHaveBeenCalledTimes(1));
    expect((await speak(id, turnId)).statusCode).toBe(409);
    release(toneWav(0.2));
    expect((await first).statusCode).toBe(200);
    expect(synthesize).toHaveBeenCalledTimes(1);
  });
});
