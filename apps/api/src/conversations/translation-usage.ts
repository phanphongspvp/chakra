import type { Prisma } from '@prisma/client';
import type { Database } from '../db/database.js';

export type TranslationStatus = 'reserved' | 'done' | 'failed' | 'unknown';
export type TranslationRow = {
  status: TranslationStatus;
  reason: string | null;
  text: string | null;
  reservedAt: Date;
};

export async function translationRow(
  database: Database | Prisma.TransactionClient,
  sessionId: string,
  turnId: string,
): Promise<TranslationRow | undefined> {
  const row = await database.conversationTranslation.findUnique({
    where: { sessionId_turnId: { sessionId, turnId } },
    select: { status: true, reason: true, text: true, reservedAt: true },
  });
  return row ? { status: row.status as TranslationStatus, reason: row.reason, text: row.text, reservedAt: row.reservedAt } : undefined;
}

// Giữ chỗ cho đúng lượt. Chỉ lấy lại khi lần trước thất bại an toàn (failed) hoặc giữ chỗ đã quá cũ,
// nên kết quả "chưa xác định" (unknown) và bản dịch đã có (done) không bị gọi lại.
// Hạn mức token vẫn nằm ở llm_usage; bảng này chỉ giữ trạng thái chống trùng.
export async function reserveTranslation(
  tx: Prisma.TransactionClient,
  ids: { userId: string; sessionId: string; turnId: string },
  staleBefore: Date,
) {
  const changed = await tx.$executeRaw`
    INSERT INTO conversation_translations (session_id, turn_id, user_id, status)
    VALUES (${ids.sessionId}::uuid, ${ids.turnId}::uuid, ${ids.userId}::uuid, 'reserved')
    ON CONFLICT (session_id, turn_id) DO UPDATE
      SET status = 'reserved', reason = NULL, text = NULL,
          reserved_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
      WHERE conversation_translations.status = 'failed'
         OR (conversation_translations.status = 'reserved' AND conversation_translations.reserved_at <= ${staleBefore})`;
  return changed === 1;
}

export type TranslationResult =
  | { status: 'done'; text: string }
  | { status: 'failed'; reason: 'provider' }
  | { status: 'unknown'; reason: 'timeout' | 'invalid' | 'error' };

export async function markTranslation(
  tx: Prisma.TransactionClient,
  sessionId: string,
  turnId: string,
  result: TranslationResult,
) {
  await tx.conversationTranslation.updateMany({
    where: { sessionId, turnId, status: 'reserved' },
    data: result.status === 'done'
      ? { status: 'done', reason: null, text: result.text }
      : { status: result.status, reason: result.reason, text: null },
  });
}
