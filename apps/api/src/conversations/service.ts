import type { Pool } from 'pg';
import { conversationSchema, conversationSummarySchema, turnSchema, type SendTurn } from '@companion/shared';
import { fakeConversationProvider, type ConversationProvider } from './provider.js';

export class ConversationError extends Error {
  constructor(public statusCode: number) { super('Không thể xử lý buổi hội thoại.'); }
}

type TurnRow = { turn_id: string; input: string; status: string; answer: string | null };
const toTurn = (row: TurnRow) => turnSchema.parse({ turnId: row.turn_id, input: row.input, status: row.status, answer: row.answer });

export function conversationService(database: Pool, provider: ConversationProvider = fakeConversationProvider) {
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

  async function send(userId: string, sessionId: string, request: SendTurn) {
    const client = await database.connect();
    try {
      await client.query('BEGIN');
      await client.query("SET LOCAL lock_timeout = '2s'");
      await client.query("SET LOCAL statement_timeout = '5s'");
      await client.query("SET LOCAL idle_in_transaction_session_timeout = '10s'");
      // Khóa theo buổi: các lượt không thể xen kẽ; crash sẽ tự rollback và nhả khóa.
      const owned = await client.query('SELECT id FROM conversations WHERE id = $1 AND user_id = $2 FOR UPDATE', [sessionId, userId]);
      if (!owned.rowCount) throw new ConversationError(404);
      const existing = (await client.query<TurnRow>(
        'SELECT turn_id, input, status, answer FROM conversation_turns WHERE session_id = $1 AND turn_id = $2',
        [sessionId, request.turnId])).rows[0];
      if (existing && existing.input !== request.input) throw new ConversationError(409);
      if (existing?.status === 'replied') {
        await client.query('COMMIT');
        return toTurn(existing);
      }

      const controller = new AbortController();
      let timer: ReturnType<typeof setTimeout> | undefined;
      let turn;
      try {
        const answer = await Promise.race([
          provider.reply(request.input, controller.signal),
          new Promise<never>((_resolve, reject) => {
            timer = setTimeout(() => { controller.abort(); reject(new Error('Hết thời gian giả lập.')); }, 1000);
          }),
        ]);
        turn = turnSchema.parse({ ...request, status: 'replied', answer });
      } catch {
        turn = turnSchema.parse({ ...request, status: 'failed', answer: null });
      } finally {
        clearTimeout(timer);
      }
      await client.query(
        `INSERT INTO conversation_turns (session_id, turn_id, input, status, answer) VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (session_id, turn_id) DO UPDATE SET status = EXCLUDED.status, answer = EXCLUDED.answer`,
        [sessionId, turn.turnId, turn.input, turn.status, turn.answer]);
      await client.query('COMMIT');
      return turn;
    } catch (error) {
      await client.query('ROLLBACK');
      if (error instanceof ConversationError) throw error;
      throw new ConversationError(503);
    } finally {
      client.release();
    }
  }

  return { list, create, read, send };
}
