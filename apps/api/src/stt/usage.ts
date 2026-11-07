import type { Prisma } from '@prisma/client';
import type { Database } from '../db/database.js';
import type { SttConfig } from './config.js';

// Khóa advisory theo nhóm (khóa thứ nhất): 1 = khóa buổi (lease lock riêng), 2 = hạn mức LLM,
// 3 = hạn mức STT.
export const STT_BUDGET_LOCK = 3;

export type SttUsageStatus = 'reserved' | 'done' | 'failed' | 'unknown';

export async function sttUsageStatus(database: Database | Prisma.TransactionClient, sessionId: string, turnId: string): Promise<SttUsageStatus | undefined> {
  const row = await database.sttUsage.findUnique({
    where: { sessionId_turnId: { sessionId, turnId } },
    select: { status: true },
  });
  return row?.status as SttUsageStatus | undefined;
}

// Giữ chỗ trong giao dịch ngắn và commit TRƯỚC khi gọi nhà cung cấp, cùng cách với llm_usage.
// Chỉ được gọi trong giao dịch. Trả false khi sẽ vượt hạn mức hoặc lượt đang ở trạng thái không được thử lại.
export async function reserveSttUsage(
  tx: Prisma.TransactionClient,
  ids: { userId: string; sessionId: string; turnId: string },
  bytes: number,
  limits: Pick<SttConfig, 'userDailyRequests' | 'globalDailyRequests'>,
) {
  await tx.$queryRaw`SELECT 1 AS locked FROM (SELECT pg_advisory_xact_lock(${STT_BUDGET_LOCK}::int, 0::int)) AS lock`;
  const used = (await tx.$queryRaw<{ user_requests: number; requests: number }[]>`
    SELECT (count(*) FILTER (WHERE user_id = ${ids.userId}::uuid))::int AS user_requests,
           count(*)::int AS requests
    FROM stt_usage WHERE day = (CURRENT_TIMESTAMP AT TIME ZONE 'UTC')::date`)[0]!;
  if (used.user_requests + 1 > limits.userDailyRequests || used.requests + 1 > limits.globalDailyRequests) return false;
  // Lượt failed (bị từ chối rõ ràng, chưa phát sinh phí) được giữ chỗ lại; trạng thái khác giữ nguyên.
  const changed = await tx.$executeRaw`
    INSERT INTO stt_usage (user_id, session_id, turn_id, bytes, status)
    VALUES (${ids.userId}::uuid, ${ids.sessionId}::uuid, ${ids.turnId}::uuid, ${bytes}, 'reserved')
    ON CONFLICT (session_id, turn_id) DO UPDATE
      SET day = EXCLUDED.day, bytes = EXCLUDED.bytes, status = 'reserved'
      WHERE stt_usage.status = 'failed'`;
  return changed === 1;
}

export async function markSttUsage(tx: Prisma.TransactionClient, sessionId: string, turnId: string, status: SttUsageStatus) {
  await tx.sttUsage.updateMany({
    where: { sessionId, turnId, status: 'reserved' },
    data: { status },
  });
}
