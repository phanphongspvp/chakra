import type { PoolClient } from 'pg';
import type { LlmConfig } from './llm.js';

// Khóa advisory theo nhóm (khóa thứ nhất): 1 = khóa buổi, 2 = khóa hạn mức toàn hệ thống.
export const SESSION_LOCK = 1;
const BUDGET_LOCK = 2;

// Giữ chỗ hạn mức trong giao dịch ngắn và commit TRƯỚC khi gọi nhà cung cấp; nhờ vậy gửi đồng thời
// hay khởi động lại giữa chừng không làm hạn mức bị đánh giá thấp. Trả null khi sẽ vượt hạn mức.
export async function reserveUsage(client: PoolClient, ids: { userId: string; sessionId: string; turnId: string }, tokens: number, limits: LlmConfig) {
  await client.query('SELECT pg_advisory_xact_lock($1, 0)', [BUDGET_LOCK]);
  const used = (await client.query<{ user_requests: number; user_tokens: number; requests: number; tokens: number }>(
    `SELECT (count(*) FILTER (WHERE user_id = $1))::int AS user_requests,
            (COALESCE(sum(COALESCE(used_tokens, reserved_tokens)) FILTER (WHERE user_id = $1), 0))::int AS user_tokens,
            count(*)::int AS requests,
            COALESCE(sum(COALESCE(used_tokens, reserved_tokens)), 0)::int AS tokens
     FROM llm_usage WHERE day = (CURRENT_TIMESTAMP AT TIME ZONE 'UTC')::date`, [ids.userId])).rows[0]!;
  if (used.user_requests + 1 > limits.userDailyRequests || used.requests + 1 > limits.globalDailyRequests ||
      used.user_tokens + tokens > limits.userDailyTokens || used.tokens + tokens > limits.globalDailyTokens) return null;
  const inserted = await client.query<{ id: string }>(
    'INSERT INTO llm_usage (user_id, session_id, turn_id, reserved_tokens) VALUES ($1, $2, $3, $4) RETURNING id',
    [ids.userId, ids.sessionId, ids.turnId, tokens]);
  return inserted.rows[0]!.id;
}
