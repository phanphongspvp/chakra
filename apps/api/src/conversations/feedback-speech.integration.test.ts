import { randomBytes, randomUUID } from 'node:crypto';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Writable } from 'node:stream';
import type { Pool } from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { conversationSummarySchema, topicIds } from '@companion/shared';
import { buildApp } from '../app.js';
import { authConfig } from '../auth/config.js';
import { provisionAccount } from '../auth/accounts.js';
import { tokenHash } from '../auth/service.js';
import { databaseUrl, openDatabase, type Database } from '../db/database.js';
import { createAdminPool, migratePrisma } from '../test-database.js';
import { llmConfig } from './llm.js';
import { fakeConversationProvider, ProviderError, type ConversationProvider } from './provider.js';
import type { Tts } from '../tts/tts.js';
import { ttsConfig } from '../tts/config.js';
import { fakeTtsProvider, TtsError } from '../tts/provider.js';
import { createSpeechStore } from '../tts/storage.js';

const base = new URL(databaseUrl(process.env.TEST_DATABASE_URL));
if (!base.pathname.endsWith('_test')) throw new Error('TEST_DATABASE_URL phải có hậu tố _test.');
const name = `chakra_feedback_speech_test_${randomUUID().replaceAll('-', '')}`;
const isolated = new URL(base);
isolated.pathname = `/${name}`;
const origin = 'http://localhost:5173';
const feedbackContent = {
  priority: 'Dùng thì quá khứ cho hành động đã xong',
  explanation: 'Hành động đã xảy ra nên động từ cần ở thì quá khứ.',
  example: 'I went to school yesterday.',
};

describe('phát âm câu ví dụ của nhận xét trên PostgreSQL thật', () => {
  let admin: Pool;
  let sql: Pool;
  let app: ReturnType<typeof buildApp>;
  let database: Database;
  let speechDir: string;
  let created = false;
  let cookieA: string;
  let cookieB: string;
  let logs = '';
  let speech: Tts;
  let feedbackMode: 'ok' | 'reject' = 'ok';
  const reply = vi.fn<ConversationProvider['reply']>();
  const synthesize = vi.fn(fakeTtsProvider.synthesize);
  const headers = (cookie = cookieA) => ({ origin, 'content-type': 'application/json', cookie });
  const create = async () => {
    const response = await app.inject({ method: 'POST', url: '/conversations', headers: headers(), payload: { topicId: topicIds[0] } });
    expect(response.statusCode).toBe(201);
    return conversationSummarySchema.parse(response.json()).id;
  };
  const send = async (id: string) => {
    const turnId = randomUUID();
    const response = await app.inject({
      method: 'POST', url: `/conversations/${id}/turns`, headers: headers(), payload: { turnId, input: 'Hello!' },
    });
    expect(response.statusCode).toBe(200);
    return turnId;
  };
  const end = (id: string) => app.inject({ method: 'POST', url: `/conversations/${id}/end`, headers: headers(), payload: {} });
  // Buổi đã kết thúc với nhận xét `done` có câu ví dụ.
  const endedWithFeedback = async () => {
    const id = await create();
    const turnId = await send(id);
    expect((await end(id)).statusCode).toBe(200);
    return { id, turnId };
  };
  const speakFeedback = (id: string, options: { cookie?: string; origin?: string; payload?: unknown } = {}) => app.inject({
    method: 'POST', url: `/conversations/${id}/feedback/speech`,
    headers: { origin: options.origin ?? origin, 'content-type': 'application/json', cookie: options.cookie ?? cookieA },
    payload: (options.payload ?? {}) as Record<string, unknown>,
  });
  const speakTurn = (id: string, turnId: string) => app.inject({
    method: 'POST', url: `/conversations/${id}/turns/${turnId}/speech`, headers: headers(), payload: {},
  });
  const openApp = async (overrides: { tts?: Record<string, string> } = {}) => {
    const stream = new Writable({ write(chunk, _encoding, done) { logs += chunk.toString(); done(); } });
    speech = {
      provider: { synthesize },
      config: ttsConfig({
        TTS_TIMEOUT_MS: '500', TTS_MAX_CHARS: '400', TTS_USER_DAILY_REQUESTS: '40', TTS_GLOBAL_DAILY_REQUESTS: '200', ...overrides.tts,
      }),
      store: createSpeechStore(speechDir, 24 * 60 * 60 * 1000),
    };
    app = buildApp({ logger: { stream, serializers: { req: (request) => ({ method: request.method }) },
      redact: ['req.headers.cookie', 'req.headers.authorization', 'res.headers["set-cookie"]'] } },
    database, authConfig({ APP_ORIGIN: origin }),
    { llm: { provider: { reply, translate: fakeConversationProvider.translate }, config: { ...llmConfig({}), timeoutMs: 500 } }, tts: speech });
    await app.ready();
  };

  beforeAll(async () => {
    admin = createAdminPool(base.href);
    await admin.query(`CREATE DATABASE "${name}"`);
    created = true;
    migratePrisma(isolated.href);
    database = await openDatabase(isolated.href);
    sql = createAdminPool(isolated.href);
    speechDir = await mkdtemp(join(tmpdir(), 'chakra-feedback-speech-test-'));
    const cookies: string[] = [];
    for (const username of ['fb_speech_user_a', 'fb_speech_user_b']) {
      const userId = await provisionAccount(database, username, 'fake-feedback-speech-password-123');
      const token = randomBytes(32).toString('hex');
      await sql.query("INSERT INTO auth_sessions (token_hash, user_id, expires_at) VALUES ($1, $2, CURRENT_TIMESTAMP + interval '1 hour')", [tokenHash(token), userId]);
      cookies.push(`chakra-session=${token}`);
    }
    [cookieA, cookieB] = cookies as [string, string];
  }, 20000);
  beforeEach(async () => {
    await sql.query('DELETE FROM conversations');
    await sql.query('DELETE FROM llm_usage');
    for (const fileName of await readdir(speechDir)) await rm(join(speechDir, fileName), { force: true });
    logs = '';
    feedbackMode = 'ok';
    reply.mockReset().mockImplementation(async (messages, signal, systemPrompt) => {
      if (systemPrompt.includes('English writing coach')) {
        if (feedbackMode === 'reject') throw new ProviderError('rejected', 400);
        return { text: JSON.stringify(feedbackContent), tokens: 50 };
      }
      return fakeConversationProvider.reply(messages, signal, systemPrompt);
    });
    synthesize.mockReset().mockImplementation(fakeTtsProvider.synthesize);
    await openApp();
  });
  afterEach(async () => { await app?.close(); });
  afterAll(async () => {
    await database?.$disconnect();
    await sql?.end();
    if (speechDir) await rm(speechDir, { recursive: true, force: true });
    try { if (created) await admin.query(`DROP DATABASE "${name}" WITH (FORCE)`); }
    finally { await admin?.end(); }
  });

  it('đọc đúng câu ví dụ đã lưu, bấm lại dùng cache và không gọi nhà cung cấp lần hai', async () => {
    const { id } = await endedWithFeedback();
    const first = await speakFeedback(id);
    expect(first.statusCode).toBe(200);
    expect(first.headers['content-type']).toBe('audio/wav');
    expect(first.headers['x-speech-cache']).toBe('miss');
    expect(first.rawPayload.subarray(0, 4).toString('latin1')).toBe('RIFF');
    expect(synthesize).toHaveBeenCalledTimes(1);
    expect(synthesize.mock.calls[0]![0]).toBe('I went to school yesterday.');
    const second = await speakFeedback(id);
    expect(second.statusCode).toBe(200);
    expect(second.headers['x-speech-cache']).toBe('hit');
    expect(second.rawPayload).toEqual(first.rawPayload);
    expect(synthesize).toHaveBeenCalledTimes(1);
    expect(await readdir(speechDir)).toHaveLength(1);
  });

  it('chặn người lạ, người chưa đăng nhập, sai origin, mã buổi và body không hợp lệ', async () => {
    const { id } = await endedWithFeedback();
    expect((await speakFeedback(id, { cookie: '' })).statusCode).toBe(401);
    expect((await speakFeedback(id, { origin: 'https://attacker.example' })).statusCode).toBe(403);
    expect((await speakFeedback(id, { cookie: cookieB })).statusCode).toBe(404);
    expect((await speakFeedback(randomUUID())).statusCode).toBe(404);
    expect((await app.inject({ method: 'POST', url: '/conversations/invalid/feedback/speech', headers: headers(), payload: {} })).statusCode).toBe(400);
    // Không nhận văn bản tùy ý từ client: body phải là JSON rỗng.
    expect((await speakFeedback(id, { payload: { text: 'Say something else' } })).statusCode).toBe(400);
    expect(synthesize).not.toHaveBeenCalled();
  });

  it('buổi chưa có nhận xét trả 404, nhận xét chưa done hoặc không có câu ví dụ trả 409', async () => {
    const open = await create();
    await send(open);
    expect((await speakFeedback(open)).statusCode).toBe(404);
    feedbackMode = 'reject';
    const failed = await create();
    await send(failed);
    const ended = await end(failed);
    expect(ended.json()).toMatchObject({ feedback: { status: 'failed' } });
    expect((await speakFeedback(failed)).statusCode).toBe(409);
    expect(synthesize).not.toHaveBeenCalled();
  });

  it('dùng chung hạn mức TTS với câu trả lời của lượt, theo cả hai chiều', async () => {
    await app.close();
    await openApp({ tts: { TTS_USER_DAILY_REQUESTS: '1' } });
    // Câu ví dụ dùng hết suất thì lượt nghe câu trả lời AI bị chặn trước khi gọi nhà cung cấp.
    const first = await endedWithFeedback();
    expect((await speakFeedback(first.id)).statusCode).toBe(200);
    expect((await speakTurn(first.id, first.turnId)).statusCode).toBe(429);
    expect(synthesize).toHaveBeenCalledTimes(1);
    // Cache vẫn phục vụ được khi đã hết suất.
    expect((await speakFeedback(first.id)).headers['x-speech-cache']).toBe('hit');

    // Chiều ngược lại: câu trả lời AI dùng hết suất thì câu ví dụ bị chặn.
    await sql.query('DELETE FROM conversations');
    const second = await endedWithFeedback();
    expect((await speakTurn(second.id, second.turnId)).statusCode).toBe(200);
    expect((await speakFeedback(second.id)).statusCode).toBe(429);
    expect(synthesize).toHaveBeenCalledTimes(2);
  });

  it('hết giờ là chưa xác định: không tự gọi lại cho cùng nhận xét', async () => {
    await app.close();
    await openApp({ tts: { TTS_TIMEOUT_MS: '100' } });
    const { id } = await endedWithFeedback();
    synthesize.mockImplementationOnce(() => new Promise<Buffer>(() => {}));
    expect((await speakFeedback(id)).statusCode).toBe(502);
    const usage = await sql.query<{ status: string }>('SELECT status FROM feedback_speech_usage WHERE session_id = $1', [id]);
    expect(usage.rows.map((row) => row.status)).toEqual(['unknown']);
    expect((await speakFeedback(id)).statusCode).toBe(502);
    expect(synthesize).toHaveBeenCalledTimes(1);
    expect(await readdir(speechDir)).toEqual([]);
  });

  it('bị từ chối rõ ràng thì cho bấm lại; file mất trước hạn trả 410 rồi tạo lại', async () => {
    const { id } = await endedWithFeedback();
    synthesize.mockRejectedValueOnce(new TtsError('rejected', 400));
    expect((await speakFeedback(id)).statusCode).toBe(502);
    expect((await speakFeedback(id)).statusCode).toBe(200);
    for (const fileName of await readdir(speechDir)) await speech.store.remove(fileName);
    expect((await speakFeedback(id)).statusCode).toBe(410);
    const again = await speakFeedback(id);
    expect(again.statusCode).toBe(200);
    expect(again.headers['x-speech-cache']).toBe('miss');
    expect(synthesize).toHaveBeenCalledTimes(3);
  });

  it('hai yêu cầu đồng thời chỉ gọi nhà cung cấp một lần', async () => {
    const { id } = await endedWithFeedback();
    let release!: () => void;
    synthesize.mockImplementationOnce((text, signal) => new Promise<Buffer>((resolve) => {
      release = () => resolve(fakeTtsProvider.synthesize(text, signal));
    }));
    const first = speakFeedback(id);
    await vi.waitFor(() => expect(synthesize).toHaveBeenCalledTimes(1));
    expect((await speakFeedback(id)).statusCode).toBe(409);
    release();
    expect((await first).statusCode).toBe(200);
    expect(synthesize).toHaveBeenCalledTimes(1);
  });

  it('không ghi câu ví dụ, âm thanh, cookie hay lỗi nhà cung cấp vào log', async () => {
    const { id } = await endedWithFeedback();
    synthesize.mockRejectedValueOnce(new Error('secret-tts-provider-message'));
    await speakFeedback(id);
    expect(logs).not.toContain(feedbackContent.example);
    expect(logs).not.toContain('secret-tts-provider-message');
    expect(logs).not.toContain(cookieA.split('=')[1]!);
  });
});
