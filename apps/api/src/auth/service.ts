import { createHash, randomBytes } from 'node:crypto';
import type { Prisma } from '@prisma/client';
import type { SessionResponse } from '@companion/shared';
import type { Database } from '../db/database.js';
import { hashPassword, verifyPassword } from './password.js';

export const sessionSeconds = 8 * 60 * 60;
export const tokenHash = (token: string) => createHash('sha256').update(token).digest('hex');

type SessionClient = Database | Prisma.TransactionClient;

/**
 * Tạo phiên mới cho tài khoản đang hoạt động. Dùng chung cho đăng nhập và
 * xác minh email; gọi trong transaction của người gọi khi cần nguyên tử.
 */
export async function issueSessionToken(client: SessionClient, userId: string, previousToken?: string) {
  const token = randomBytes(32).toString('hex');
  await client.authSession.deleteMany({ where: { expiresAt: { lte: new Date() } } });
  if (previousToken) await client.authSession.deleteMany({ where: { tokenHash: tokenHash(previousToken) } });
  // INSERT ... SELECT giữ kiểm tra active nguyên tử như truy vấn pg cũ.
  const rows = await client.$queryRaw<{ user_id: string }[]>`
    INSERT INTO auth_sessions (token_hash, user_id, expires_at)
    SELECT ${tokenHash(token)}, user_id, CURRENT_TIMESTAMP + interval '8 hours' FROM user_accounts
    WHERE user_id = ${userId}::uuid AND active RETURNING user_id`;
  return rows.length > 0 ? token : null;
}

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

  // Định danh có thể là tên tài khoản CLI hoặc email đã xác minh của tài khoản tự đăng ký.
  async function login(identifier: string, password: string, previousToken?: string) {
    const account = await database.userAccount.findFirst({
      where: { OR: [{ username: identifier }, { email: identifier }] },
      select: { userId: true, passwordHash: true, active: true, emailVerifiedAt: true },
    });
    const valid = await verifyPassword(account?.passwordHash ?? await dummyHash, password);
    // Email do chủ hệ thống gán cho tài khoản CLI chỉ dùng cho nhắc học, không dùng đăng nhập.
    const emailLogin = identifier.includes('@');
    if (!valid || !account?.active || (emailLogin && !account.emailVerifiedAt)) return null;
    const token = await database.$transaction(
      (tx) => issueSessionToken(tx, account.userId, previousToken),
      { timeout: 5000, maxWait: 5000 },
    );
    if (!token) return null;
    const profile = await session(token);
    return profile ? { token, profile } : null;
  }

  return { session, login, logout };
}
