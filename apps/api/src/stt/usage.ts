import type { PoolClient } from 'pg';
import type { SttConfig } from './config.js';

// Khóa advisory theo nhóm (khóa thứ nhất): 1 = khóa buổi (dùng chung với hội thoại), 2 = hạn mức LLM,
// 3 = hạn mức STT.
export const STT_BUDGET_LOCK = 3;

export type SttUsageStatus = 'reserved' | 'done' | 'failed' | 'unknown';

export async function sttUsageStatus(client: PoolClient, sessionId: string, turnId: string): Promise<SttUsageStatus | undefined> {
  const result = await client.query<{ status: SttUsageStatus }>(
    'SELECT status FROM stt_usage WHERE session_id = $1 AND turn_id = $2', [sessionId, turnId]);
  return result.rows[0]?.status;
}

// Giữ chỗ trong giao dịch ngắn và commit TRƯỚC khi gọi nhà cung cấp, cùng cách với llm_usage.
// Chỉ được gọi trong giao dịch. Trả false khi sẽ vượt hạn mức hoặc lượt đang ở trạng thái không được thử lại.
export async function reserveSttUsage(
  client: PoolClient,
  ids: { userId: string; sessionId: string; turnId: string },
  bytes: number,
  limits: Pick<SttConfig, 'userDailyRequests' | 'globalDailyRequests'>,
) {
  await client.query('SELECT pg_advisory_xact_lock($1, 0)', [STT_BUDGET_LOCK]);
  const used = (await client.query<{ user_requests: number; requests: number }>(
    `SELECT (count(*) FILTER (WHERE user_id = $1))::int AS user_requests,
            count(*)::int AS requests
     FROM stt_usage WHERE day = (CURRENT_TIMESTAMP AT TIME ZONE 'UTC')::date`, [ids.userId])).rows[0]!;
  if (used.user_requests + 1 > limits.userDailyRequests || used.requests + 1 > limits.globalDailyRequests) return false;
  // Lượt failed (bị từ chối rõ ràng, chưa phát sinh phí) được giữ chỗ lại; trạng thái khác giữ nguyên.
  const inserted = await client.query(
    `INSERT INTO stt_usage (user_id, session_id, turn_id, bytes, status) VALUES ($1, $2, $3, $4, 'reserved')
     ON CONFLICT (session_id, turn_id) DO UPDATE
       SET day = EXCLUDED.day, bytes = EXCLUDED.bytes, status = 'reserved'
       WHERE stt_usage.status = 'failed'
     RETURNING 1`, [ids.userId, ids.sessionId, ids.turnId, bytes]);
  return (inserted.rowCount ?? 0) === 1;
}

export async function markSttUsage(client: PoolClient, sessionId: string, turnId: string, status: SttUsageStatus) {
  await client.query(
    "UPDATE stt_usage SET status = $3 WHERE session_id = $1 AND turn_id = $2 AND status = 'reserved'",
    [sessionId, turnId, status]);
}
