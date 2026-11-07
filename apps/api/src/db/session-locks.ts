import { randomUUID } from 'node:crypto';
import type { Database } from './database.js';

const RETRY_MS = 25;

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// Lease lock thay cho pg_advisory_lock session-level: không giữ transaction/connection
// trong lúc gọi AI. expires_at tự hết hạn nếu tiến trình API dừng giữa chừng.
export async function acquireSessionLock(database: Database, sessionId: string, options: { ttlMs: number; waitMs: number }) {
  const token = randomUUID();
  const deadline = Date.now() + options.waitMs;
  while (true) {
    const rows = await database.$queryRaw<{ token: string }[]>`
      INSERT INTO session_locks (session_id, token, expires_at)
      VALUES (${sessionId}::uuid, ${token}::uuid, CURRENT_TIMESTAMP + (${options.ttlMs} * INTERVAL '1 millisecond'))
      ON CONFLICT (session_id) DO UPDATE
        SET token = EXCLUDED.token, expires_at = EXCLUDED.expires_at
        WHERE session_locks.expires_at <= CURRENT_TIMESTAMP
      RETURNING token::text AS token`;
    if (rows[0]?.token === token) return token;
    if (Date.now() >= deadline) throw new Error('Không lấy được khóa xử lý buổi.');
    await wait(RETRY_MS);
  }
}

export async function releaseSessionLock(database: Database, sessionId: string, token: string) {
  await database.$executeRaw`
    DELETE FROM session_locks
    WHERE session_id = ${sessionId}::uuid AND token = ${token}::uuid`;
}
