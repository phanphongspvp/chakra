import type { FastifyBaseLogger } from 'fastify';
import type { Pool, PoolClient } from 'pg';
import {
  conversationSchema, conversationSummarySchema, dailyTopicResponseSchema, topicById, dailyTopicId, turnSchema, type SendTurn,
} from '@companion/shared';
import { buildContext } from './context.js';
import { createLlm, type Llm } from './llm.js';
import { ProviderError } from './provider.js';
import { reserveUsage, SESSION_LOCK } from './usage.js';
import { hasAudioSignature } from '../stt/audio.js';
import { createStt, type Stt } from '../stt/stt.js';
import { SttError, type AudioMimeType } from '../stt/provider.js';
import { markSttUsage, reserveSttUsage, sttUsageStatus } from '../stt/usage.js';
import { createTts, type Tts } from '../tts/tts.js';
import { TtsError } from '../tts/provider.js';
import { markTtsUsage, expireTtsUsage, reserveTtsUsage, ttsUsageRow, type TtsUsageRow } from '../tts/usage.js';

export class ConversationError extends Error {
  constructor(public statusCode: number, message = 'Không thể xử lý buổi hội thoại.') { super(message); }
}

type TurnRow = { turn_id: string; input: string; status: string; answer: string | null };
const toTurn = (row: TurnRow) => turnSchema.parse({ turnId: row.turn_id, input: row.input, status: row.status, answer: row.answer });

type Outcome = { status: 'replied'; answer: string; used: number } | { status: 'failed'; used: number } | { status: 'unknown' };

class SttTimeout extends Error {}
class TtsTimeout extends Error {}

// Câu trả lời dài bất thường chỉ đọc phần đầu, cắt ở ranh giới từ để không tốn phí và không cắt giữa từ.
export function speechText(answer: string, maxChars: number) {
  const text = answer.trim();
  if (text.length <= maxChars) return text;
  const cut = text.slice(0, maxChars);
  const boundary = cut.search(/\s+\S*$/);
  return (boundary > 0 ? cut.slice(0, boundary) : cut).trim();
}

// Chỉ dùng lại file còn hạn: file đã bị dọn hoặc hết hạn thì phải tạo lại.
function reusableSpeechFile(usage: TtsUsageRow | undefined) {
  if (usage?.status === 'done' && usage.file_name && usage.expires_at && usage.expires_at.getTime() > Date.now()) {
    return usage.file_name;
  }
  return undefined;
}

// Giữ chỗ còn mới thì chờ; kết quả chưa xác định thì không gọi lại để tránh tính phí hai lần.
function assertSpeechUsageIdle(usage: TtsUsageRow | undefined, staleBefore: Date) {
  if (usage?.status === 'reserved' && usage.reserved_at.getTime() > staleBefore.getTime()) {
    throw new ConversationError(409, 'Đang tạo giọng nói cho lượt này. Hãy chờ một chút rồi bấm Phát lại.');
  }
  if (usage?.status === 'unknown') {
    throw new ConversationError(502, 'Chưa rõ nhà cung cấp đã tạo âm thanh cho lượt này chưa. Để tránh phí hai lần, hãy đọc câu trả lời bằng văn bản.');
  }
}

// Giữ chỗ thất bại: lượt khác vừa giữ chỗ/kết thúc trong lúc chờ khóa, hoặc đã hết hạn mức.
function throwSpeechReserveFailure(current: TtsUsageRow | undefined): never {
  if (current?.status === 'reserved' || current?.status === 'done') {
    throw new ConversationError(409, 'Đang tạo giọng nói cho lượt này. Hãy chờ một chút rồi bấm Phát lại.');
  }
  if (current?.status === 'unknown') {
    throw new ConversationError(502, 'Chưa rõ nhà cung cấp đã tạo âm thanh cho lượt này chưa. Để tránh phí hai lần, hãy đọc câu trả lời bằng văn bản.');
  }
  throw new ConversationError(429, 'Đã hết hạn mức tạo giọng nói. Hãy đọc câu trả lời bằng văn bản và thử lại sau.');
}

// Mỗi lượt gửi/ghi âm giữ một kết nối suốt lúc chờ khóa buổi và chờ nhà cung cấp. Pool chỉ có 5 kết nối nên giới hạn
// số lượt này để luôn chừa kết nối cho đăng nhập/đọc; lượt vượt giới hạn chờ trong bộ nhớ, không giữ kết nối.
const MAX_ACTIVE_SENDS = 3;

async function transact<T>(client: PoolClient, work: () => Promise<T>) {
  await client.query('BEGIN');
  try {
    await client.query("SET LOCAL statement_timeout = '5s'");
    await client.query("SET LOCAL idle_in_transaction_session_timeout = '10s'");
    const value = await work();
    await client.query('COMMIT');
    return value;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  }
}

const upsertTurn = (client: PoolClient, sessionId: string, turn: { turnId: string; input: string; status: string; answer: string | null }) =>
  client.query(
    `INSERT INTO conversation_turns (session_id, turn_id, input, status, answer) VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (session_id, turn_id) DO UPDATE SET status = EXCLUDED.status, answer = EXCLUDED.answer`,
    [sessionId, turn.turnId, turn.input, turn.status, turn.answer]);

export type ConversationDeps = { llm?: Llm; stt?: Stt; tts?: Tts };

// Gom phụ thuộc nhà cung cấp vào một đối tượng: thêm lớp mới không phải sửa danh sách tham số ở mọi nơi gọi.
export function conversationService(database: Pool, log: FastifyBaseLogger, deps: ConversationDeps = {}) {
  const llm = deps.llm ?? createLlm({});
  const stt = deps.stt ?? createStt({});
  const tts = deps.tts ?? createTts({});
  const { provider, config } = llm;
  const allowedBytes = stt.config.maxBytes;
  let activeSends = 0;
  const waitingSends: (() => void)[] = [];

  // Giữ kết nối chỉ trong giao dịch ngắn; lời gọi nhà cung cấp không giữ kết nối của pool.
  async function withClient<T>(work: (client: PoolClient) => Promise<T>) {
    const client = await database.connect();
    try {
      return await work(client);
    } finally {
      client.release();
    }
  }

  async function list(userId: string) {
    const result = await database.query<{ id: string; created_at: Date; topic: string | null; topic_title: string | null }>(
      'SELECT id, created_at, topic, topic_title FROM conversations WHERE user_id = $1 ORDER BY created_at DESC, id DESC', [userId]);
    return result.rows.map((row) => conversationSummarySchema.parse({
      id: row.id, createdAt: row.created_at.toISOString(), topic: row.topic, topicTitle: row.topic_title,
    }));
  }

  async function create(userId: string, topicId: string) {
    // Danh sách chủ đề là nguồn tiêu đề tại thời điểm tạo; lưu lại để lịch sử không phụ thuộc danh sách sau này.
    const topicTitle = topicById(topicId)?.title ?? null;
    const result = await database.query<{ id: string; created_at: Date; topic: string | null; topic_title: string | null }>(
      'INSERT INTO conversations (user_id, topic, topic_title) VALUES ($1, $2, $3) RETURNING id, created_at, topic, topic_title',
      [userId, topicId, topicTitle]);
    const row = result.rows[0]!;
    return conversationSummarySchema.parse({
      id: row.id, createdAt: row.created_at.toISOString(), topic: row.topic, topicTitle: row.topic_title,
    });
  }

  // Chủ đề gợi ý hôm nay tính từ người dùng và ngày UTC; không gọi AI, không cần lưu trạng thái.
  function topicToday(userId: string, now = new Date()) {
    const date = now.toISOString().slice(0, 10);
    return dailyTopicResponseSchema.parse({ date, topicId: dailyTopicId(userId, date) });
  }

  async function read(userId: string, sessionId: string) {
    const result = await database.query<{ id: string; created_at: Date; topic: string | null; topic_title: string | null; turns: unknown }>(
      `SELECT c.id, c.created_at, c.topic, c.topic_title, COALESCE(
        (SELECT json_agg(json_build_object('turnId', t.turn_id, 'input', t.input, 'status', t.status, 'answer', t.answer) ORDER BY t.position)
         FROM conversation_turns t WHERE t.session_id = c.id), '[]') AS turns
       FROM conversations c WHERE c.id = $1 AND c.user_id = $2`, [sessionId, userId]);
    const row = result.rows[0];
    if (!row) throw new ConversationError(404);
    return conversationSchema.parse({
      id: row.id, createdAt: row.created_at.toISOString(), topic: row.topic, topicTitle: row.topic_title, turns: row.turns,
    });
  }

  // Gọi nhà cung cấp ngoài mọi giao dịch. Không bao giờ tự thử lại: lỗi không rõ kết quả → 'unknown'.
  async function callProvider(messages: Parameters<typeof provider.reply>[0], systemPrompt: string, reserved: number): Promise<Outcome> {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const reply = await Promise.race([
        provider.reply(messages, controller.signal, systemPrompt),
        new Promise<never>((_resolve, reject) => {
          timer = setTimeout(() => { controller.abort(); reject(new Error('Hết thời gian chờ nhà cung cấp.')); }, config.timeoutMs);
        }),
      ]);
      const answer = reply.text.trim();
      const used = reply.tokens !== undefined && Number.isInteger(reply.tokens) && reply.tokens >= 0 ? reply.tokens : reserved;
      if (answer.length < 1 || answer.length > 2000) {
        log.warn({ llm: { reason: 'invalid' } }, 'Nhà cung cấp AI không trả kết quả dùng được.');
        return { status: 'failed', used };
      }
      return { status: 'replied', answer, used };
    } catch (error) {
      if (error instanceof ProviderError) {
        log.warn({ llm: { reason: error.kind, status: error.status } }, 'Nhà cung cấp AI không trả kết quả dùng được.');
        return { status: 'failed', used: error.kind === 'rejected' ? 0 : reserved };
      }
      // Chỉ ghi loại lỗi, không ghi thông điệp: có thể chứa dữ liệu từ nhà cung cấp.
      log.warn({ llm: { reason: controller.signal.aborted ? 'timeout' : 'error' } }, 'Không rõ nhà cung cấp AI đã xử lý lượt chưa.');
      return { status: 'unknown' };
    } finally {
      clearTimeout(timer);
    }
  }

  async function sendLocked(client: PoolClient, userId: string, sessionId: string, request: SendTurn) {
    const prepared = await transact(client, async () => {
      const owned = await client.query<{ topic: string | null }>('SELECT topic FROM conversations WHERE id = $1 AND user_id = $2', [sessionId, userId]);
      if (!owned.rowCount) throw new ConversationError(404);
      const existing = (await client.query<TurnRow>(
        'SELECT turn_id, input, status, answer FROM conversation_turns WHERE session_id = $1 AND turn_id = $2',
        [sessionId, request.turnId])).rows[0];
      if (existing && existing.input !== request.input) throw new ConversationError(409);
      // replied/unknown trả lại kết quả đã lưu; failed (chắc chắn chưa có kết quả) và transcribed (đã chép lời,
      // chưa gọi LLM xong) mới được gọi LLM lại.
      if (existing && existing.status !== 'failed' && existing.status !== 'transcribed') return { turn: toTurn(existing) };

      // Có giữ chỗ chưa chốt mà chưa có kết quả: lần gọi trước bị ngắt giữa chừng (vd. tiến trình dừng).
      const open = await client.query('SELECT 1 FROM llm_usage WHERE session_id = $1 AND turn_id = $2 AND used_tokens IS NULL', [sessionId, request.turnId]);
      if (open.rowCount) {
        const turn = turnSchema.parse({ ...request, status: 'unknown', answer: null });
        await upsertTurn(client, sessionId, turn);
        return { turn };
      }

      const history = await client.query<{ input: string; answer: string }>(
        `SELECT input, answer FROM (
           SELECT input, answer, position FROM conversation_turns
           WHERE session_id = $1 AND status = 'replied' AND turn_id <> $2 ORDER BY position DESC LIMIT $3
         ) recent ORDER BY position`, [sessionId, request.turnId, config.contextTurns]);
      const context = buildContext(history.rows, request.input, config, topicById(owned.rows[0]!.topic));
      const reserved = context.inputTokens + config.maxOutputTokens;
      const usageId = await reserveUsage(client, { userId, sessionId, turnId: request.turnId }, reserved, config);
      if (!usageId) throw new ConversationError(429, 'Đã hết hạn mức sử dụng AI. Hãy thử lại sau.');
      return { messages: context.messages, systemPrompt: context.systemPrompt, reserved, usageId };
    });
    if ('turn' in prepared) return prepared.turn;

    const outcome = await callProvider(prepared.messages, prepared.systemPrompt, prepared.reserved);
    const turn = turnSchema.parse({ ...request, status: outcome.status, answer: outcome.status === 'replied' ? outcome.answer : null });
    // Nếu bước này lỗi, giữ chỗ vẫn chưa chốt nên gửi lại sẽ thành 'unknown' thay vì gọi lần hai.
    await transact(client, async () => {
      if (outcome.status !== 'unknown') await client.query('UPDATE llm_usage SET used_tokens = $2 WHERE id = $1', [prepared.usageId, outcome.used]);
      await upsertTurn(client, sessionId, turn);
    });
    return turn;
  }

  // Chỉ ghi loại lỗi và mã HTTP; không ghi âm thanh, bản chép lời hay thông điệp của nhà cung cấp.
  async function markStt(client: PoolClient, sessionId: string, turnId: string, status: 'failed' | 'unknown') {
    await transact(client, async () => { await markSttUsage(client, sessionId, turnId, status); }).catch(() => undefined);
  }

  async function callStt(file: string, mimeType: AudioMimeType, signal?: AbortSignal) {
    const controller = new AbortController();
    const relay = () => controller.abort();
    signal?.addEventListener('abort', relay, { once: true });
    // Sự kiện abort đã qua trước khi đăng ký thì không tới relay; hủy ngay để không gửi âm thanh đi.
    if (signal?.aborted) controller.abort();
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([
        stt.provider.transcribe(file, mimeType, controller.signal),
        new Promise<never>((_resolve, reject) => {
          timer = setTimeout(() => { controller.abort(); reject(new SttTimeout()); }, stt.config.timeoutMs);
        }),
      ]);
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', relay);
    }
  }

  function validateAudio(audio: Buffer, mimeType: AudioMimeType) {
    if (audio.length === 0) throw new ConversationError(400, 'Âm thanh rỗng. Hãy ghi âm lại.');
    if (audio.length > allowedBytes) throw new ConversationError(413, 'Âm thanh quá lớn. Hãy ghi đoạn ngắn hơn.');
    if (!hasAudioSignature(audio, mimeType)) throw new ConversationError(400, 'Tệp âm thanh không hợp lệ hoặc không khớp định dạng.');
  }

  // Kiểm tra chủ sở hữu, lượt đã có và giữ chỗ trước khi gọi STT: mọi bước nằm trong một giao dịch ngắn.
  async function prepareTranscription(client: PoolClient, userId: string, sessionId: string, request: { turnId: string; audio: Buffer }, signal?: AbortSignal) {
    const owned = await client.query('SELECT id FROM conversations WHERE id = $1 AND user_id = $2', [sessionId, userId]);
    if (!owned.rowCount) throw new ConversationError(404);
    const existing = (await client.query<TurnRow>(
      'SELECT turn_id, input, status, answer FROM conversation_turns WHERE session_id = $1 AND turn_id = $2',
      [sessionId, request.turnId])).rows[0];
    if (existing) return { turn: toTurn(existing) };

    // Lượt đã có giữ chỗ nghĩa là lần gọi trước đang chạy hoặc tiến trình đã dừng: không gọi STT lần hai.
    const usage = await sttUsageStatus(client, sessionId, request.turnId);
    if (usage && usage !== 'failed') throw new ConversationError(409, 'Lượt ghi âm này đã hoặc đang được xử lý. Hãy ghi một lượt mới.');
    // Trình duyệt đã ngắt kết nối trong lúc chờ slot/khóa: không giữ chỗ, không gọi STT; gửi lại cùng lượt vẫn được.
    if (signal?.aborted) throw new ConversationError(503, 'Yêu cầu đã bị hủy. Hãy gửi lại bản ghi.');
    const reserved = await reserveSttUsage(client, { userId, sessionId, turnId: request.turnId }, request.audio.length, stt.config);
    if (!reserved) throw new ConversationError(429, 'Đã hết hạn mức nhận dạng giọng nói. Hãy thử lại sau.');
    return { reserved: true as const };
  }

  // Ghi nhận lượt lỗi và đổi lỗi của nhà cung cấp thành phản hồi cho người dùng; luôn kết thúc bằng lỗi.
  async function failTranscription(client: PoolClient, sessionId: string, turnId: string, error: unknown, signal?: AbortSignal): Promise<never> {
    const aborted = signal?.aborted ?? false;
    if (error instanceof SttError) {
      const status = error.kind === 'rejected' ? 'failed' : 'unknown';
      log.warn({ stt: { reason: error.kind, status: error.status } }, 'Nhà cung cấp nhận dạng giọng nói không trả kết quả dùng được.');
      await markStt(client, sessionId, turnId, status);
      // 429 của Gemini là giới hạn tần suất/hạn mức, không phải âm thanh sai; cho thử lại sau và báo đúng loại.
      if (status === 'failed' && error.status === 429) throw new ConversationError(429, 'Gemini đang giới hạn tần suất nhận dạng. Hãy chờ một phút rồi thử lại.');
      if (status === 'failed') throw new ConversationError(422, 'Không nhận dạng được âm thanh. Hãy ghi âm lại.');
      // Đã xử lý (có thể đã tính phí) nhưng không có lời nói: không gọi lại lượt này, báo người dùng ghi lại.
      if (error.kind === 'empty') throw new ConversationError(422, 'Không nghe thấy lời nói. Hãy ghi âm lại.');
      throw new ConversationError(502, 'Chưa rõ nhà cung cấp đã xử lý âm thanh chưa. Hãy ghi một lượt mới.');
    }
    log.warn({ stt: { reason: error instanceof SttTimeout ? 'timeout' : aborted ? 'cancelled' : 'error' } }, 'Không rõ nhà cung cấp nhận dạng giọng nói đã xử lý chưa.');
    await markStt(client, sessionId, turnId, 'unknown');
    throw new ConversationError(502, 'Chưa rõ nhà cung cấp đã xử lý âm thanh chưa. Hãy ghi một lượt mới.');
  }

  async function transcribeLocked(client: PoolClient, userId: string, sessionId: string, request: { turnId: string; audio: Buffer; mimeType: AudioMimeType }, signal?: AbortSignal) {
    validateAudio(request.audio, request.mimeType);

    const prepared = await transact(client, () => prepareTranscription(client, userId, sessionId, request, signal));
    if ('turn' in prepared) {
      // Đã chép lời nhưng chưa có câu trả lời (tiến trình dừng giữa chừng): chỉ gọi LLM, không gọi lại STT.
      if (prepared.turn.status === 'transcribed') return sendLocked(client, userId, sessionId, { turnId: request.turnId, input: prepared.turn.input });
      return prepared.turn;
    }

    let file: string;
    try {
      file = await stt.tempStore.write(request.audio);
    } catch {
      await markStt(client, sessionId, request.turnId, 'failed');
      throw new ConversationError(503, 'Không thể xử lý âm thanh. Hãy thử lại.');
    }

    let transcript: string;
    try {
      transcript = (await callStt(file, request.mimeType, signal) ?? '').replaceAll('\u0000', '').trim();
    } catch (error) {
      return failTranscription(client, sessionId, request.turnId, error, signal);
    } finally {
      await stt.tempStore.remove(file);
    }

    if (!transcript) {
      log.warn({ stt: { reason: 'empty' } }, 'Bản chép lời rỗng.');
      await markStt(client, sessionId, request.turnId, 'unknown');
      throw new ConversationError(422, 'Không nghe thấy lời nói. Hãy ghi âm lại.');
    }
    // Model có thể trả câu giải thích thay vì bản chép lời; chỉ nhận nội dung nằm trong giới hạn của hợp đồng.
    if (transcript.length > 2000) {
      log.warn({ stt: { reason: 'invalid' } }, 'Bản chép lời không dùng được.');
      await markStt(client, sessionId, request.turnId, 'unknown');
      throw new ConversationError(502, 'Không nhận dạng được nội dung phù hợp. Hãy ghi một lượt mới.');
    }

    // Lưu bản chép lời ngay, trước khi gọi LLM: LLM lỗi hay tiến trình dừng vẫn không mất và không chạy lại STT.
    await transact(client, async () => {
      await upsertTurn(client, sessionId, { turnId: request.turnId, input: transcript, status: 'transcribed', answer: null });
      await markSttUsage(client, sessionId, request.turnId, 'done');
    });
    return sendLocked(client, userId, sessionId, { turnId: request.turnId, input: transcript });
  }

  async function withSlot<T>(work: () => Promise<T>) {
    if (activeSends < MAX_ACTIVE_SENDS) activeSends++;
    else await new Promise<void>((resolve) => waitingSends.push(resolve));
    try {
      return await work();
    } finally {
      // Chuyển thẳng chỗ cho lượt đang chờ, nếu có.
      const next = waitingSends.shift();
      if (next) next(); else activeSends--;
    }
  }

  async function send(userId: string, sessionId: string, request: SendTurn) {
    return withSlot(() => sendWithConnection(userId, sessionId, request));
  }

  async function sendWithConnection(userId: string, sessionId: string, request: SendTurn) {
    const client = await database.connect();
    let broken = false;
    try {
      // Khóa advisory kiểu phiên (không phải giao dịch) giữ thứ tự các lượt trong buổi mà không để giao dịch nhàn rỗi
      // trong lúc chờ AI; kết nối rớt thì PostgreSQL tự nhả khóa. Thời gian chờ khóa phải dài hơn timeout của AI.
      await client.query("SELECT set_config('lock_timeout', $1, false)", [`${config.timeoutMs + 5000}ms`]);
      await client.query('SELECT pg_advisory_lock($1, hashtext($2))', [SESSION_LOCK, sessionId]);
      return await sendLocked(client, userId, sessionId, request);
    } catch (error) {
      if (error instanceof ConversationError) throw error;
      throw new ConversationError(503);
    } finally {
      try {
        await client.query('SELECT pg_advisory_unlock($1, hashtext($2))', [SESSION_LOCK, sessionId]);
        await client.query('RESET lock_timeout');
      } catch { broken = true; }
      client.release(broken);
    }
  }

  async function transcribe(userId: string, sessionId: string, request: { turnId: string; audio: Buffer; mimeType: AudioMimeType }, signal?: AbortSignal) {
    return withSlot(() => transcribeWithConnection(userId, sessionId, request, signal));
  }

  async function transcribeWithConnection(userId: string, sessionId: string, request: { turnId: string; audio: Buffer; mimeType: AudioMimeType }, signal?: AbortSignal) {
    const client = await database.connect();
    let broken = false;
    try {
      // Ghi âm chờ cả STT lẫn LLM trong cùng khóa buổi, nên thời gian chờ khóa dài hơn tổng hai timeout.
      await client.query("SELECT set_config('lock_timeout', $1, false)", [`${stt.config.timeoutMs + config.timeoutMs + 10000}ms`]);
      await client.query('SELECT pg_advisory_lock($1, hashtext($2))', [SESSION_LOCK, sessionId]);
      return await transcribeLocked(client, userId, sessionId, request, signal);
    } catch (error) {
      if (error instanceof ConversationError) throw error;
      throw new ConversationError(503);
    } finally {
      try {
        await client.query('SELECT pg_advisory_unlock($1, hashtext($2))', [SESSION_LOCK, sessionId]);
        await client.query('RESET lock_timeout');
      } catch { broken = true; }
      client.release(broken);
    }
  }

  // Gọi TTS ngoài giao dịch, không tự thử lại: lỗi không rõ kết quả → 'unknown' và không gọi lại cùng lượt.
  // Không ngắt lời gọi khi trình duyệt đóng kết nối: để nó chạy tới hạn của chính nó rồi lưu âm thanh, vì kết quả
  // chắc chắn (đã trả phí hoặc chưa) tốt hơn trạng thái "chưa xác định" khóa vĩnh viễn lượt đọc.
  async function callTts(text: string) {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const wav = await Promise.race([
        tts.provider.synthesize(text, controller.signal),
        new Promise<never>((_resolve, reject) => {
          timer = setTimeout(() => { controller.abort(); reject(new TtsTimeout()); }, tts.config.timeoutMs);
        }),
      ]);
      // Chỉ nhận WAV hoàn chỉnh: adapter chịu trách nhiệm thêm header cho PCM thô.
      if (wav.length === 0 || wav.subarray(0, 4).toString('latin1') !== 'RIFF') {
        // Nhà cung cấp đã xử lý nhưng trả dữ liệu không dùng được: có thể đã tính phí → 'unknown', không gọi lại.
        log.warn({ tts: { reason: 'invalid' } }, 'Nhà cung cấp giọng nói không trả âm thanh dùng được.');
        return { status: 'unknown' as const };
      }
      return { status: 'done' as const, wav };
    } catch (error) {
      if (error instanceof TtsError) {
        log.warn({ tts: { reason: error.kind, status: error.status } }, 'Nhà cung cấp giọng nói không trả kết quả dùng được.');
        // Chỉ 'rejected' (4xx: chưa tạo âm thanh, chưa tính phí) mới chắc chắn được thử lại.
        return error.kind === 'rejected'
          ? { status: 'failed' as const, httpStatus: error.status }
          : { status: 'unknown' as const };
      }
      // Chỉ ghi loại lỗi, không ghi thông điệp: có thể chứa dữ liệu từ nhà cung cấp.
      log.warn({ tts: { reason: controller.signal.aborted ? 'timeout' : 'error' } }, 'Không rõ nhà cung cấp giọng nói đã xử lý lượt chưa.');
      return { status: 'unknown' as const };
    } finally {
      clearTimeout(timer);
    }
  }

  async function markTts(sessionId: string, turnId: string, status: 'failed' | 'unknown') {
    await withClient((client) => transact(client, async () => {
      await markTtsUsage(client, sessionId, turnId, status);
    })).catch(() => undefined);
  }

  // Kiểm tra lượt và giữ chỗ tạo giọng nói trong một giao dịch ngắn; trả về file còn hạn hoặc nội dung cần đọc.
  async function prepareSpeech(client: PoolClient, userId: string, sessionId: string, turnId: string, signal: AbortSignal | undefined, staleBefore: Date) {
    const turn = (await client.query<{ status: string; answer: string | null }>(
      `SELECT t.status, t.answer FROM conversation_turns t JOIN conversations c ON c.id = t.session_id
       WHERE t.session_id = $1 AND t.turn_id = $2 AND c.user_id = $3`, [sessionId, turnId, userId])).rows[0];
    if (!turn) throw new ConversationError(404);
    if (turn.status !== 'replied' || !turn.answer) throw new ConversationError(409, 'Lượt này chưa có câu trả lời để đọc.');
    const usage = await ttsUsageRow(client, sessionId, turnId);
    const fileName = reusableSpeechFile(usage);
    if (fileName) return { fileName };
    assertSpeechUsageIdle(usage, staleBefore);
    // Trình duyệt đã đóng kết nối trước khi giữ chỗ: không phát sinh phí.
    if (signal?.aborted) throw new ConversationError(503, 'Yêu cầu đã bị hủy. Hãy bấm Phát lại.');
    const text = speechText(turn.answer, tts.config.maxChars);
    const reserved = await reserveTtsUsage(client, { userId, sessionId, turnId }, text.length, tts.config, staleBefore);
    if (!reserved) throwSpeechReserveFailure(await ttsUsageRow(client, sessionId, turnId));
    return { text };
  }

  // Tạo giọng nói cho câu trả lời đã lưu: không gọi lại STT/LLM, không tạo lượt mới.
  async function speech(userId: string, sessionId: string, turnId: string, signal?: AbortSignal) {
    // Giữ chỗ quá lâu nghĩa là tiến trình đã dừng giữa chừng: cho tạo lại thay vì khóa lượt đọc vĩnh viễn.
    const staleBefore = new Date(Date.now() - Math.max(2 * tts.config.timeoutMs, 60_000));
    const client = await database.connect();
    let prepared: { fileName: string } | { text: string };
    try {
      prepared = await transact(client, () => prepareSpeech(client, userId, sessionId, turnId, signal, staleBefore));
    } finally {
      client.release();
    }

    if ('fileName' in prepared) {
      try {
        return { wav: await tts.store.read(prepared.fileName), cached: true };
      } catch {
        // File đã bị dọn (ví dụ máy chủ khởi động lại): cho tạo lại khi người dùng bấm Phát lần nữa.
        await withClient((client) => transact(client, async () => {
          await expireTtsUsage(client, sessionId, turnId);
        })).catch(() => undefined);
        throw new ConversationError(410, 'Âm thanh đã được dọn. Hãy bấm Phát để tạo lại.');
      }
    }

    const outcome = await callTts(prepared.text);
    if (outcome.status === 'unknown') {
      await markTts(sessionId, turnId, 'unknown');
      throw new ConversationError(502, 'Chưa rõ nhà cung cấp đã tạo âm thanh chưa. Để tránh phí hai lần, hãy đọc câu trả lời bằng văn bản.');
    }
    if (outcome.status === 'failed') {
      await markTts(sessionId, turnId, 'failed');
      // 429 của Gemini là giới hạn tần suất/hạn mức; câu trả lời văn bản vẫn dùng được.
      if (outcome.httpStatus === 429) throw new ConversationError(429, 'Gemini đang giới hạn tần suất tạo giọng nói. Hãy đọc văn bản và thử lại sau.');
      throw new ConversationError(502, 'Không tạo được giọng nói cho lượt này. Câu trả lời văn bản vẫn có sẵn.');
    }

    let fileName: string;
    try {
      fileName = await tts.store.write(outcome.wav);
    } catch {
      await markTts(sessionId, turnId, 'failed');
      throw new ConversationError(503, 'Không lưu được âm thanh. Hãy bấm Phát lại.');
    }
    const expiresAt = new Date(Date.now() + tts.config.retentionHours * 60 * 60 * 1000);
    try {
      await withClient((client) => transact(client, async () => {
        await markTtsUsage(client, sessionId, turnId, 'done', { fileName, expiresAt });
      }));
    } catch {
      await tts.store.remove(fileName);
      await markTts(sessionId, turnId, 'failed');
      throw new ConversationError(503, 'Không lưu được âm thanh. Hãy bấm Phát lại.');
    }
    return { wav: outcome.wav, cached: false };
  }

  return { list, create, read, topicToday, send, transcribe, speech };
}
