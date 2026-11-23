import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { buildOtpMessage } from './otp-email.js';
import { hashPassword, verifyPassword } from './password.js';
import { issueSessionToken } from './service.js';
import type { Database } from '../db/database.js';
import type { EmailProvider } from '../email/provider.js';

export const registrationCodeMinutes = 10;
export const verificationTokenMinutes = 10;
export const maxVerificationAttempts = 5;
const CODE_TTL_MS = registrationCodeMinutes * 60 * 1000;
const TOKEN_TTL_MS = verificationTokenMinutes * 60 * 1000;
const RESEND_COOLDOWN_MS = 60 * 1000;
const MAX_SENDS_PER_HOUR = 3;

export type RegistrationResult = 'accepted' | 'registered' | 'throttled' | 'send_failed';

const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

/**
 * Đăng ký công khai bằng email @gmail.com (CHAKRA-148), luồng:
 * email → OTP → token xác minh → mật khẩu + đồng ý quyền riêng tư.
 *
 * Mật khẩu chỉ được gửi ở bước cuối và chỉ lưu dạng băm khi tạo tài khoản.
 * Bản chờ chưa xác minh không có mật khẩu, nên yêu cầu đăng ký lặp không thể
 * đặt mật khẩu thay chủ hộp thư. Email đã có tài khoản trả lỗi rõ ràng theo
 * yêu cầu sản phẩm ngày 23/11/2026 (đã bỏ chống dò email của AC-06 cũ).
 */
export function registrationService(
  database: Database,
  provider: EmailProvider,
  now: () => Date = () => new Date(),
) {
  /**
   * Ghi nhận một lần gửi theo email và trả false nếu vượt giới hạn.
   * Câu SQL nguyên tử để hai yêu cầu đồng thời không cùng vượt ngưỡng.
   */
  async function consumeThrottle(email: string, cooldownMs: number) {
    const at = now();
    const rows = await database.$queryRaw<{ send_count: number }[]>`
      INSERT INTO registration_throttles (email, window_started_at, send_count, last_sent_at)
      VALUES (${email}, ${at}, 1, ${at})
      ON CONFLICT (email) DO UPDATE SET
        window_started_at = CASE
          WHEN registration_throttles.window_started_at <= ${at} - interval '1 hour' THEN ${at}
          ELSE registration_throttles.window_started_at END,
        send_count = CASE
          WHEN registration_throttles.window_started_at <= ${at} - interval '1 hour' THEN 1
          ELSE registration_throttles.send_count + 1 END,
        last_sent_at = ${at}
      WHERE (
          registration_throttles.window_started_at <= ${at} - interval '1 hour'
          OR registration_throttles.send_count < ${MAX_SENDS_PER_HOUR}
        )
        AND (
          ${cooldownMs}::int = 0
          OR registration_throttles.last_sent_at
            <= ${at} - (${Math.ceil(cooldownMs / 1000)}::int * interval '1 second')
        )
      RETURNING send_count`;
    return rows.length === 1;
  }

  /**
   * Dọn bản chờ và bộ đếm cũ theo giờ. Bộ đếm chỉ cần cửa sổ 1 giờ, bản chờ
   * giữ 24 giờ để còn gửi lại muộn.
   */
  let lastSweepAt = 0;
  async function sweepExpired() {
    const at = now();
    if (at.getTime() - lastSweepAt < 60 * 60 * 1000) return;
    lastSweepAt = at.getTime();
    const cutoff = new Date(at.getTime() - 24 * 60 * 60 * 1000);
    await database.registrationThrottle.deleteMany({ where: { windowStartedAt: { lte: cutoff } } });
    await database.pendingRegistration.deleteMany({ where: { updatedAt: { lte: cutoff } } });
  }

  async function accountExists(email: string) {
    return (await database.userAccount.count({ where: { OR: [{ email }, { username: email }] } })) > 0;
  }

  function nextCode() {
    return String(randomInt(0, 1_000_000)).padStart(6, '0');
  }

  async function deliver(email: string, code: string) {
    try {
      await provider.send(buildOtpMessage({ to: email, code, minutes: registrationCodeMinutes }));
      return 'accepted' as const;
    } catch {
      // Không ghi email hay mã vào log; người dùng có thể yêu cầu mã mới.
      return 'send_failed' as const;
    }
  }

  async function createPending(email: string) {
    const at = now();
    const code = nextCode();
    const codeHash = await hashPassword(code);
    await database.pendingRegistration.create({
      data: {
        email, codeHash, updatedAt: at,
        codeExpiresAt: new Date(at.getTime() + CODE_TTL_MS),
      },
    });
    return deliver(email, code);
  }

  /**
   * Cấp mã mới và huỷ token xác minh cũ. Không đụng tới mật khẩu vì bản chờ
   * không lưu mật khẩu trước khi hoàn tất.
   */
  async function refreshCode(email: string) {
    const at = now();
    const code = nextCode();
    const codeHash = await hashPassword(code);
    const updated = await database.pendingRegistration.updateMany({
      where: { email },
      data: {
        codeHash, failedAttempts: 0, codeExpiresAt: new Date(at.getTime() + CODE_TTL_MS),
        verifiedAt: null, verificationTokenHash: null, verificationExpiresAt: null, updatedAt: at,
      },
    });
    if (updated.count !== 1) return 'accepted' as const;
    return deliver(email, code);
  }

  async function pending(email: string) {
    return database.pendingRegistration.findUnique({ where: { email } });
  }

  /** Bước 1: chỉ nhận email; email đã có tài khoản trả lỗi rõ ràng theo yêu cầu mới. */
  async function register({ email }: { email: string }) {
    await sweepExpired().catch(() => undefined);
    if (await accountExists(email)) return 'registered';
    if (!await consumeThrottle(email, RESEND_COOLDOWN_MS)) return 'throttled';

    const existing = await pending(email);
    if (existing?.verifiedAt && existing.verificationExpiresAt && existing.verificationExpiresAt > now()) {
      // Đã xác minh và còn token: không gửi thêm, không phá token đang chờ đặt mật khẩu.
      return 'accepted';
    }
    if (existing) return refreshCode(email);
    return createPending(email);
  }

  async function resend(email: string) {
    await sweepExpired().catch(() => undefined);
    if (await accountExists(email)) return 'registered';
    if (!await consumeThrottle(email, RESEND_COOLDOWN_MS)) return 'throttled';

    const existing = await pending(email);
    if (!existing) return 'accepted';
    // Gửi lại là hành động rõ ràng: cấp mã mới và huỷ token cũ, kể cả khi đã xác minh,
    // để phục hồi khi người dùng tải lại trang và mất token trong bộ nhớ.
    return refreshCode(email);
  }

  /**
   * Bước 2: mã đúng trả token xác minh, chưa tạo tài khoản hay phiên.
   * Token chỉ lưu SHA-256 và dùng một lần.
   */
  async function verify(email: string, code: string) {
    const at = now();
    const existing = await pending(email);
    if (!existing || existing.verifiedAt || existing.codeExpiresAt.getTime() <= at.getTime()) return null;

    if (!await verifyPassword(existing.codeHash, code)) {
      const failed = existing.failedAttempts + 1;
      if (failed >= maxVerificationAttempts) {
        // Huỷ mã sau quá số lần thử; người dùng phải yêu cầu mã mới.
        await database.pendingRegistration.deleteMany({ where: { email, codeHash: existing.codeHash } });
      } else {
        await database.pendingRegistration.updateMany({
          where: { email, codeHash: existing.codeHash },
          data: { failedAttempts: failed, updatedAt: at },
        });
      }
      return null;
    }

    const token = randomBytes(32).toString('hex');
    const updated = await database.pendingRegistration.updateMany({
      where: { email, codeHash: existing.codeHash, verifiedAt: null },
      data: {
        verifiedAt: at,
        verificationTokenHash: hashToken(token),
        verificationExpiresAt: new Date(at.getTime() + TOKEN_TTL_MS),
        updatedAt: at,
      },
    });
    return updated.count === 1 ? token : null;
  }

  /**
   * Bước 3: token xác minh + mật khẩu + đồng ý mới tạo tài khoản và phiên.
   * Trả token phiên, hoặc null nếu token sai/hết hạn/đã dùng.
   */
  async function complete({ email, verificationToken, password }: {
    email: string; verificationToken: string; password: string;
  }) {
    const at = now();
    const existing = await pending(email);
    if (!existing?.verifiedAt || !existing.verificationTokenHash || !existing.verificationExpiresAt) return null;
    if (existing.verificationExpiresAt.getTime() <= at.getTime()) return null;

    const provided = Buffer.from(hashToken(verificationToken), 'hex');
    const stored = Buffer.from(existing.verificationTokenHash, 'hex');
    if (provided.length !== stored.length || !timingSafeEqual(provided, stored)) return null;

    const passwordHash = await hashPassword(password);
    return database.$transaction(async (tx) => {
      // Xoá trước để token chỉ dùng được một lần, kể cả khi hai yêu cầu đồng thời.
      const deleted = await tx.pendingRegistration.deleteMany({
        where: {
          email, verificationTokenHash: existing.verificationTokenHash, verifiedAt: { not: null },
        },
      });
      if (deleted.count !== 1) return null;
      const account = await tx.userAccount.findFirst({
        where: { OR: [{ email }, { username: email }] },
        select: { userId: true },
      });
      if (account) return null;
      const user = await tx.user.create({ data: {}, select: { id: true } });
      await tx.userAccount.create({
        data: {
          userId: user.id,
          username: email,
          email,
          passwordHash,
          emailVerifiedAt: existing.verifiedAt,
          termsAcceptedAt: at,
        },
      });
      return issueSessionToken(tx, user.id);
    }, { timeout: 5000, maxWait: 5000 });
  }

  return { register, resend, verify, complete };
}
