import { createHash, randomBytes } from 'node:crypto';
import type { SessionResponse } from '@companion/shared';
import type { Database } from '../db/database.js';
import { hashPassword, verifyPassword } from './password.js';

export const sessionSeconds = 8 * 60 * 60;
export const tokenHash = (token: string) => createHash('sha256').update(token).digest('hex');

export function authService(database: Database) {
  const dummyHash = hashPassword(randomBytes(32).toString('hex'));

  async function session(token: string | undefined): Promise<SessionResponse | null> {
    if (!token || !/^[a-f0-9]{64}$/.test(token)) return null;
    const row = await database.authSession.findFirst({
      where: { tokenHash: tokenHash(token), expiresAt: { gt: new Date() }, account: { active: true } },
      select: {
        expiresAt: true,
        account: {
          select: {
            userId: true,
            username: true,
            user: { select: { createdAt: true, autoDifficulty: true } },
          },
        },
      },
    });
    return row ? {
      user: {
        id: row.account.userId, username: row.account.username,
        createdAt: row.account.user.createdAt.toISOString(), autoDifficulty: row.account.user.autoDifficulty,
      },
      expiresAt: row.expiresAt.toISOString(),
    } : null;
  }

  async function logout(token: string | undefined) {
    if (token) await database.authSession.deleteMany({ where: { tokenHash: tokenHash(token) } });
  }

  async function login(username: string, password: string, previousToken?: string) {
    const account = await database.userAccount.findUnique({
      where: { username },
      select: { userId: true, passwordHash: true, active: true },
    });
    const valid = await verifyPassword(account?.passwordHash ?? await dummyHash, password);
    if (!valid || !account?.active) return null;
    const token = randomBytes(32).toString('hex');
    const inserted = await database.$transaction(async (tx) => {
      await tx.authSession.deleteMany({ where: { expiresAt: { lte: new Date() } } });
      if (previousToken) await tx.authSession.deleteMany({ where: { tokenHash: tokenHash(previousToken) } });
      // INSERT ... SELECT giữ kiểm tra active nguyên tử như truy vấn pg cũ.
      const rows = await tx.$queryRaw<{ user_id: string }[]>`
        INSERT INTO auth_sessions (token_hash, user_id, expires_at)
        SELECT ${tokenHash(token)}, user_id, CURRENT_TIMESTAMP + interval '8 hours' FROM user_accounts
        WHERE user_id = ${account.userId}::uuid AND active RETURNING user_id`;
      return rows.length > 0;
    }, { timeout: 5000, maxWait: 5000 });
    if (!inserted) return null;
    const profile = await session(token);
    return profile ? { token, profile } : null;
  }

  return { session, login, logout };
}
