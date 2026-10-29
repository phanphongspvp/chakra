import type { PoolClient } from 'pg';
import type { TtsConfig } from './config.js';

// Khóa advisory theo nhóm: 1 = khóa buổi, 2 = hạn mức LLM, 3 = hạn mức STT, 4 = hạn mức TTS.
export const TTS_BUDGET_LOCK = 4;

export type TtsUsageStatus = 'reserved' | 'done' | 'failed' | 'unknown';
export type TtsUsageRow = { status: TtsUsageStatus; file_name: string | null; expires_at: Date | null; reserved_at: Date };

export async function ttsUsageRow(client: PoolClient, sessionId: string, turnId: string): Promise<TtsUsageRow | undefined> {
  const result = await client.query<TtsUsageRow>(
    'SELECT status, file_name, expires_at, reserved_at FROM tts_usage WHERE session_id = $1 AND turn_id = $2',
    [sessionId, turnId]);
  return result.rows[0];
}

// Giữ chỗ trong giao dịch ngắn, commit TRƯỚC khi gọi nhà cung cấp, cùng cách với llm_usage/stt_usage.
// Trả false khi sẽ vượt hạn mức, lượt đang xử lý, hoặc kết quả trước đó chưa xác định (không được thử lại).
// `staleBefore`: dòng `reserved` cũ hơn mốc này coi như tiến trình đã dừng nên được giữ chỗ lại.
export async function reserveTtsUsage(
  client: PoolClient,
  ids: { userId: string; sessionId: string; turnId: string },
  characters: number,
  limits: Pick<TtsConfig, 'userDailyRequests' | 'globalDailyRequests'>,
  staleBefore: Date,
) {
  await client.query('SELECT pg_advisory_xact_lock($1, 0)', [TTS_BUDGET_LOCK]);
  // Hạn mức đếm số lần gọi, không đếm số lượt hội thoại: thử lại cùng một lượt vẫn tốn thêm một suất.
  const used = (await client.query<{ user_requests: number; requests: number }>(
    `SELECT COALESCE(sum(attempts) FILTER (WHERE user_id = $1), 0)::int AS user_requests,
            COALESCE(sum(attempts), 0)::int AS requests
     FROM tts_usage WHERE day = (CURRENT_TIMESTAMP AT TIME ZONE 'UTC')::date`, [ids.userId])).rows[0]!;
  if (used.user_requests + 1 > limits.userDailyRequests || used.requests + 1 > limits.globalDailyRequests) return false;
  // Chỉ giữ chỗ lại khi lần trước bị từ chối rõ ràng, file đã hết hạn giữ, hoặc lần giữ chỗ trước đã quá cũ.
  const inserted = await client.query(
    `INSERT INTO tts_usage (user_id, session_id, turn_id, characters, status) VALUES ($1, $2, $3, $4, 'reserved')
     ON CONFLICT (session_id, turn_id) DO UPDATE
       SET day = EXCLUDED.day, characters = EXCLUDED.characters, status = 'reserved',
           file_name = NULL, expires_at = NULL, reserved_at = CURRENT_TIMESTAMP,
           attempts = CASE WHEN tts_usage.day = EXCLUDED.day THEN tts_usage.attempts + 1 ELSE 1 END
       WHERE tts_usage.status = 'failed' OR tts_usage.expires_at <= CURRENT_TIMESTAMP
          OR (tts_usage.status = 'reserved' AND tts_usage.reserved_at <= $5)
     RETURNING 1`, [ids.userId, ids.sessionId, ids.turnId, characters, staleBefore]);
  return (inserted.rowCount ?? 0) === 1;
}

export async function markTtsUsage(
  client: PoolClient,
  sessionId: string,
  turnId: string,
  status: Exclude<TtsUsageStatus, 'reserved'>,
  file?: { fileName: string; expiresAt: Date },
) {
  await client.query(
    `UPDATE tts_usage SET status = $3, file_name = $4, expires_at = $5
     WHERE session_id = $1 AND turn_id = $2 AND status = 'reserved'`,
    [sessionId, turnId, status, file?.fileName ?? null, file?.expiresAt ?? null]);
}

// File đã có nhưng không đọc được (ví dụ máy chủ khởi động lại): cho phép tạo lại khi người dùng bấm Phát.
export async function expireTtsUsage(client: PoolClient, sessionId: string, turnId: string) {
  await client.query(
    `UPDATE tts_usage SET status = 'failed', file_name = NULL, expires_at = NULL
     WHERE session_id = $1 AND turn_id = $2 AND status = 'done'`, [sessionId, turnId]);
}
