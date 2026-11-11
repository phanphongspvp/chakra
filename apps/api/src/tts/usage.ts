import type { Prisma } from '@prisma/client';
import type { Database } from '../db/database.js';
import type { TtsConfig } from './config.js';

// Khóa advisory theo nhóm: 1 = khóa buổi (lease lock riêng), 2 = hạn mức LLM, 3 = hạn mức STT,
// 4 = hạn mức TTS.
export const TTS_BUDGET_LOCK = 4;

export type TtsUsageStatus = 'reserved' | 'done' | 'failed' | 'unknown';
export type TtsUsageRow = { status: TtsUsageStatus; fileName: string | null; expiresAt: Date | null; reservedAt: Date };

export async function ttsUsageRow(database: Database | Prisma.TransactionClient, sessionId: string, turnId: string): Promise<TtsUsageRow | undefined> {
  const row = await database.ttsUsage.findUnique({
    where: { sessionId_turnId: { sessionId, turnId } },
    select: { status: true, fileName: true, expiresAt: true, reservedAt: true },
  });
  return row ? { status: row.status as TtsUsageStatus, fileName: row.fileName, expiresAt: row.expiresAt, reservedAt: row.reservedAt } : undefined;
}

// Khóa hạn mức TTS rồi kiểm tra còn suất. Hạn mức dùng chung cho câu trả lời của lượt và câu ví dụ của
// nhận xét (ADR-011), nên cộng số lần gọi từ cả hai bảng. Gọi trong giao dịch giữ chỗ.
async function ttsBudgetAvailable(
  tx: Prisma.TransactionClient,
  userId: string,
  limits: Pick<TtsConfig, 'userDailyRequests' | 'globalDailyRequests'>,
) {
  await tx.$queryRaw`SELECT 1 AS locked FROM (SELECT pg_advisory_xact_lock(${TTS_BUDGET_LOCK}::int, 0::int)) AS lock`;
  // Hạn mức đếm số lần gọi, không đếm số lượt hội thoại: thử lại cùng một lượt vẫn tốn thêm một suất.
  const used = (await tx.$queryRaw<{ user_requests: number; requests: number }[]>`
    SELECT COALESCE(sum(attempts) FILTER (WHERE user_id = ${userId}::uuid), 0)::int AS user_requests,
           COALESCE(sum(attempts), 0)::int AS requests
    FROM (SELECT user_id, attempts FROM tts_usage WHERE day = (CURRENT_TIMESTAMP AT TIME ZONE 'UTC')::date
          UNION ALL
          SELECT user_id, attempts FROM feedback_speech_usage WHERE day = (CURRENT_TIMESTAMP AT TIME ZONE 'UTC')::date) AS usage`)[0]!;
  return used.user_requests + 1 <= limits.userDailyRequests && used.requests + 1 <= limits.globalDailyRequests;
}

// Giữ chỗ trong giao dịch ngắn, commit TRƯỚC khi gọi nhà cung cấp, cùng cách với llm_usage/stt_usage.
// Trả false khi sẽ vượt hạn mức, lượt đang xử lý, hoặc kết quả trước đó chưa xác định (không được thử lại).
// `staleBefore`: dòng `reserved` cũ hơn mốc này coi như tiến trình đã dừng nên được giữ chỗ lại.
export async function reserveTtsUsage(
  tx: Prisma.TransactionClient,
  ids: { userId: string; sessionId: string; turnId: string },
  characters: number,
  limits: Pick<TtsConfig, 'userDailyRequests' | 'globalDailyRequests'>,
  staleBefore: Date,
) {
  if (!(await ttsBudgetAvailable(tx, ids.userId, limits))) return false;
  // Chỉ giữ chỗ lại khi lần trước bị từ chối rõ ràng, file đã hết hạn giữ, hoặc lần giữ chỗ trước đã quá cũ.
  const changed = await tx.$executeRaw`
    INSERT INTO tts_usage (user_id, session_id, turn_id, characters, status)
    VALUES (${ids.userId}::uuid, ${ids.sessionId}::uuid, ${ids.turnId}::uuid, ${characters}, 'reserved')
    ON CONFLICT (session_id, turn_id) DO UPDATE
      SET day = EXCLUDED.day, characters = EXCLUDED.characters, status = 'reserved',
          file_name = NULL, expires_at = NULL, reserved_at = CURRENT_TIMESTAMP,
          attempts = CASE WHEN tts_usage.day = EXCLUDED.day THEN tts_usage.attempts + 1 ELSE 1 END
      WHERE tts_usage.status = 'failed' OR tts_usage.expires_at <= CURRENT_TIMESTAMP
         OR (tts_usage.status = 'reserved' AND tts_usage.reserved_at <= ${staleBefore})`;
  return changed === 1;
}

export async function markTtsUsage(
  tx: Prisma.TransactionClient,
  sessionId: string,
  turnId: string,
  status: Exclude<TtsUsageStatus, 'reserved'>,
  file?: { fileName: string; expiresAt: Date },
) {
  await tx.ttsUsage.updateMany({
    where: { sessionId, turnId, status: 'reserved' },
    data: { status, fileName: file?.fileName ?? null, expiresAt: file?.expiresAt ?? null },
  });
}

// File đã có nhưng không đọc được (ví dụ máy chủ khởi động lại): cho phép tạo lại khi người dùng bấm Phát.
export async function expireTtsUsage(tx: Prisma.TransactionClient, sessionId: string, turnId: string) {
  await tx.ttsUsage.updateMany({
    where: { sessionId, turnId, status: 'done' },
    data: { status: 'failed', fileName: null, expiresAt: null },
  });
}

// Cùng vòng đời với các hàm trên, cho âm thanh câu ví dụ của nhận xét (khóa: buổi + request_id của nhận xét).
export async function feedbackSpeechUsageRow(database: Database | Prisma.TransactionClient, sessionId: string, requestId: string): Promise<TtsUsageRow | undefined> {
  const row = await database.feedbackSpeechUsage.findUnique({
    where: { sessionId_requestId: { sessionId, requestId } },
    select: { status: true, fileName: true, expiresAt: true, reservedAt: true },
  });
  return row ? { status: row.status as TtsUsageStatus, fileName: row.fileName, expiresAt: row.expiresAt, reservedAt: row.reservedAt } : undefined;
}

export async function reserveFeedbackSpeechUsage(
  tx: Prisma.TransactionClient,
  ids: { userId: string; sessionId: string; requestId: string },
  characters: number,
  limits: Pick<TtsConfig, 'userDailyRequests' | 'globalDailyRequests'>,
  staleBefore: Date,
) {
  if (!(await ttsBudgetAvailable(tx, ids.userId, limits))) return false;
  const changed = await tx.$executeRaw`
    INSERT INTO feedback_speech_usage (user_id, session_id, request_id, characters, status)
    VALUES (${ids.userId}::uuid, ${ids.sessionId}::uuid, ${ids.requestId}::uuid, ${characters}, 'reserved')
    ON CONFLICT (session_id, request_id) DO UPDATE
      SET day = EXCLUDED.day, characters = EXCLUDED.characters, status = 'reserved',
          file_name = NULL, expires_at = NULL, reserved_at = CURRENT_TIMESTAMP,
          attempts = CASE WHEN feedback_speech_usage.day = EXCLUDED.day THEN feedback_speech_usage.attempts + 1 ELSE 1 END
      WHERE feedback_speech_usage.status = 'failed' OR feedback_speech_usage.expires_at <= CURRENT_TIMESTAMP
         OR (feedback_speech_usage.status = 'reserved' AND feedback_speech_usage.reserved_at <= ${staleBefore})`;
  return changed === 1;
}

export async function markFeedbackSpeechUsage(
  tx: Prisma.TransactionClient,
  sessionId: string,
  requestId: string,
  status: Exclude<TtsUsageStatus, 'reserved'>,
  file?: { fileName: string; expiresAt: Date },
) {
  await tx.feedbackSpeechUsage.updateMany({
    where: { sessionId, requestId, status: 'reserved' },
    data: { status, fileName: file?.fileName ?? null, expiresAt: file?.expiresAt ?? null },
  });
}

export async function expireFeedbackSpeechUsage(tx: Prisma.TransactionClient, sessionId: string, requestId: string) {
  await tx.feedbackSpeechUsage.updateMany({
    where: { sessionId, requestId, status: 'done' },
    data: { status: 'failed', fileName: null, expiresAt: null },
  });
}
