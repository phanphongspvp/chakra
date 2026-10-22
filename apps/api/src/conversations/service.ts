import type { FastifyBaseLogger } from 'fastify';
import type { Pool, PoolClient } from 'pg';
import { conversationSchema, conversationSummarySchema, turnSchema, type SendTurn } from '@companion/shared';
import { buildContext } from './context.js';
import { createLlm, type Llm } from './llm.js';
import { ProviderError } from './provider.js';
import { reserveUsage, SESSION_LOCK } from './usage.js';

export class ConversationError extends Error {
  constructor(public statusCode: number, message = 'Không thể xử lý buổi hội thoại.') { super(message); }
}

type TurnRow = { turn_id: string; input: string; status: string; answer: string | null };
const toTurn = (row: TurnRow) => turnSchema.parse({ turnId: row.turn_id, input: row.input, status: row.status, answer: row.answer });

type Outcome = { status: 'replied'; answer: string; used: number } | { status: 'failed'; used: number } | { status: 'unknown' };

// Mỗi lượt gửi giữ một kết nối suốt lúc chờ khóa buổi và chờ AI. Pool chỉ có 5 kết nối nên giới hạn số lượt này
// để luôn chừa kết nối cho đăng nhập/đọc; lượt vượt giới hạn chờ trong bộ nhớ, không giữ kết nối.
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

export function conversationService(database: Pool, log: FastifyBaseLogger, llm: Llm = createLlm({})) {
  const { provider, config } = llm;
  let activeSends = 0;
  const waitingSends: (() => void)[] = [];

  async function list(userId: string) {
    const result = await database.query<{ id: string; created_at: Date }>(
      'SELECT id, created_at FROM conversations WHERE user_id = $1 ORDER BY created_at DESC, id DESC', [userId]);
    return result.rows.map((row) => conversationSummarySchema.parse({ id: row.id, createdAt: row.created_at.toISOString() }));
  }

  async function create(userId: string) {
    const result = await database.query<{ id: string; created_at: Date }>(
      'INSERT INTO conversations (user_id) VALUES ($1) RETURNING id, created_at', [userId]);
    const row = result.rows[0]!;
    return conversationSummarySchema.parse({ id: row.id, createdAt: row.created_at.toISOString() });
  }

  async function read(userId: string, sessionId: string) {
    const result = await database.query<{ id: string; created_at: Date; turns: unknown }>(
      `SELECT c.id, c.created_at, COALESCE(
        (SELECT json_agg(json_build_object('turnId', t.turn_id, 'input', t.input, 'status', t.status, 'answer', t.answer) ORDER BY t.position)
         FROM conversation_turns t WHERE t.session_id = c.id), '[]') AS turns
       FROM conversations c WHERE c.id = $1 AND c.user_id = $2`, [sessionId, userId]);
    const row = result.rows[0];
    if (!row) throw new ConversationError(404);
    return conversationSchema.parse({ id: row.id, createdAt: row.created_at.toISOString(), turns: row.turns });
  }

  // Gọi nhà cung cấp ngoài mọi giao dịch. Không bao giờ tự thử lại: lỗi không rõ kết quả → 'unknown'.
  async function callProvider(messages: Parameters<typeof provider.reply>[0], reserved: number): Promise<Outcome> {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const reply = await Promise.race([
        provider.reply(messages, controller.signal),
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
      const owned = await client.query('SELECT id FROM conversations WHERE id = $1 AND user_id = $2', [sessionId, userId]);
      if (!owned.rowCount) throw new ConversationError(404);
      const existing = (await client.query<TurnRow>(
        'SELECT turn_id, input, status, answer FROM conversation_turns WHERE session_id = $1 AND turn_id = $2',
        [sessionId, request.turnId])).rows[0];
      if (existing && existing.input !== request.input) throw new ConversationError(409);
      // replied/unknown trả lại kết quả đã lưu; chỉ failed (đã biết là không có kết quả) mới được gọi lại.
      if (existing && existing.status !== 'failed') return { turn: toTurn(existing) };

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
      const context = buildContext(history.rows, request.input, config);
      const reserved = context.inputTokens + config.maxOutputTokens;
      const usageId = await reserveUsage(client, { userId, sessionId, turnId: request.turnId }, reserved, config);
      if (!usageId) throw new ConversationError(429, 'Đã hết hạn mức sử dụng AI. Hãy thử lại sau.');
      return { messages: context.messages, reserved, usageId };
    });
    if ('turn' in prepared) return prepared.turn;

    const outcome = await callProvider(prepared.messages, prepared.reserved);
    const turn = turnSchema.parse({ ...request, status: outcome.status, answer: outcome.status === 'replied' ? outcome.answer : null });
    // Nếu bước này lỗi, giữ chỗ vẫn chưa chốt nên gửi lại sẽ thành 'unknown' thay vì gọi lần hai.
    await transact(client, async () => {
      if (outcome.status !== 'unknown') await client.query('UPDATE llm_usage SET used_tokens = $2 WHERE id = $1', [prepared.usageId, outcome.used]);
      await upsertTurn(client, sessionId, turn);
    });
    return turn;
  }

  async function send(userId: string, sessionId: string, request: SendTurn) {
    if (activeSends < MAX_ACTIVE_SENDS) activeSends++;
    else await new Promise<void>((resolve) => waitingSends.push(resolve));
    try {
      return await sendWithConnection(userId, sessionId, request);
    } finally {
      // Chuyển thẳng chỗ cho lượt đang chờ, nếu có.
      const next = waitingSends.shift();
      if (next) next(); else activeSends--;
    }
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

  return { list, create, read, send };
}
