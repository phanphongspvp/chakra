import { createHash, randomBytes } from 'node:crypto';
import type { SessionResponse } from '@companion/shared';
import type { Pool } from 'pg';
import { hashPassword, verifyPassword } from './password.js';

export const sessionSeconds = 8 * 60 * 60;
export const tokenHash = (token: string) => createHash('sha256').update(token).digest('hex');

export function authService(database: Pool) {
  const dummyHash = hashPassword(randomBytes(32).toString('hex'));

  async function session(token: string | undefined): Promise<SessionResponse | null> {
    if (!token || !/^[a-f0-9]{64}$/.test(token)) return null;
    const result = await database.query<{ id: string; username: string; created_at: Date; expires_at: Date }>(
      `SELECT u.id, a.username, u.created_at, s.expires_at FROM auth_sessions s
       JOIN user_accounts a ON a.user_id = s.user_id AND a.active
       JOIN users u ON u.id = a.user_id
       WHERE s.token_hash = $1 AND s.expires_at > CURRENT_TIMESTAMP`, [tokenHash(token)]);
    const row = result.rows[0];
    return row ? {
      user: { id: row.id, username: row.username, createdAt: row.created_at.toISOString() },
      expiresAt: row.expires_at.toISOString(),
    } : null;
  }

  async function logout(token: string | undefined) {
    if (token) await database.query('DELETE FROM auth_sessions WHERE token_hash = $1', [tokenHash(token)]);
  }

  async function login(username: string, password: string, previousToken?: string) {
    const result = await database.query<{ user_id: string; password_hash: string; active: boolean }>(
      'SELECT user_id, password_hash, active FROM user_accounts WHERE username = $1', [username]);
    const account = result.rows[0];
    const valid = await verifyPassword(account?.password_hash ?? await dummyHash, password);
    if (!valid || !account?.active) return null;
    const token = randomBytes(32).toString('hex');
    await database.query('DELETE FROM auth_sessions WHERE expires_at <= CURRENT_TIMESTAMP');
    await logout(previousToken);
    // INSERT kiểm tra lại active để việc vô hiệu hóa đồng thời không cấp phiên dùng được.
    const inserted = await database.query(
      `INSERT INTO auth_sessions (token_hash, user_id, expires_at)
       SELECT $1, user_id, CURRENT_TIMESTAMP + interval '8 hours' FROM user_accounts
       WHERE user_id = $2 AND active RETURNING user_id`, [tokenHash(token), account.user_id]);
    if (!inserted.rowCount) return null;
    const profile = await session(token);
    return profile ? { token, profile } : null;
  }

  return { session, login, logout };
}
