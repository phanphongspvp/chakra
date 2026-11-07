import type { Prisma } from '@prisma/client';
import type { LlmConfig } from './llm.js';

// Khóa advisory theo nhóm (khóa thứ nhất): 1 = khóa buổi (lease lock riêng), 2 = khóa hạn mức toàn hệ thống.
const BUDGET_LOCK = 2;

// Giữ chỗ hạn mức trong giao dịch ngắn và commit TRƯỚC khi gọi nhà cung cấp; nhờ vậy gửi đồng thời
// hay khởi động lại giữa chừng không làm hạn mức bị đánh giá thấp. Trả null khi sẽ vượt hạn mức.
export async function reserveUsage(
  tx: Prisma.TransactionClient,
  ids: { userId: string; sessionId: string; turnId: string },
  tokens: number,
  limits: LlmConfig,
) {
  await tx.$queryRaw`SELECT 1 AS locked FROM (SELECT pg_advisory_xact_lock(${BUDGET_LOCK}::int, 0::int)) AS lock`;
  const used = (await tx.$queryRaw<{ user_requests: number; user_tokens: number; requests: number; tokens: number }[]>`
    SELECT (count(*) FILTER (WHERE user_id = ${ids.userId}::uuid))::int AS user_requests,
           (COALESCE(sum(COALESCE(used_tokens, reserved_tokens)) FILTER (WHERE user_id = ${ids.userId}::uuid), 0))::int AS user_tokens,
           count(*)::int AS requests,
           COALESCE(sum(COALESCE(used_tokens, reserved_tokens)), 0)::int AS tokens
    FROM llm_usage WHERE day = (CURRENT_TIMESTAMP AT TIME ZONE 'UTC')::date`)[0]!;
  if (used.user_requests + 1 > limits.userDailyRequests || used.requests + 1 > limits.globalDailyRequests ||
      used.user_tokens + tokens > limits.userDailyTokens || used.tokens + tokens > limits.globalDailyTokens) return null;
  const inserted = (await tx.$queryRaw<{ id: string }[]>`
    INSERT INTO llm_usage (user_id, session_id, turn_id, reserved_tokens)
    VALUES (${ids.userId}::uuid, ${ids.sessionId}::uuid, ${ids.turnId}::uuid, ${tokens})
    RETURNING id::text AS id`)[0]!;
  return inserted.id;
}
