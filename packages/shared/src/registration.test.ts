import { describe, expect, it } from 'vitest';
import {
  completeRegistrationSchema,
  gmailAddressSchema,
  loginRequestSchema,
  registerRequestSchema,
  resendVerificationSchema,
  sessionResponseSchema,
  verificationResponseSchema,
  verifyEmailRequestSchema,
} from './index.js';

const password = 'fake-testing-password-only-123';
const token = 'a'.repeat(64);

describe('địa chỉ email đăng ký', () => {
  it('chỉ nhận @gmail.com và chuẩn hoá chữ thường', () => {
    expect(gmailAddressSchema.parse('  Learner.One@Gmail.com ')).toBe('learner.one@gmail.com');
  });

  it.each([
    'learner@example.com',
    'learner@gmail.com.evil.example',
    'learner@googlemail.com',
    'learner@notgmail.com',
    'learner',
    '@gmail.com',
  ])('từ chối %s', (value) => {
    expect(gmailAddressSchema.safeParse(value).success).toBe(false);
  });
});

describe('yêu cầu đăng ký bước email', () => {
  it('chỉ nhận email, không nhận mật khẩu hay đồng ý ở bước này', () => {
    expect(registerRequestSchema.parse({ email: 'learner.one@gmail.com' }))
      .toEqual({ email: 'learner.one@gmail.com' });
    expect(registerRequestSchema.safeParse({ email: 'learner.one@gmail.com', password }).success).toBe(false);
    expect(registerRequestSchema.safeParse({ email: 'learner.one@gmail.com', consent: true }).success).toBe(false);
    expect(registerRequestSchema.safeParse({ email: 'learner@example.com' }).success).toBe(false);
  });
});

describe('yêu cầu xác minh email', () => {
  it('nhận đúng mã 6 chữ số', () => {
    expect(verifyEmailRequestSchema.parse({ email: 'learner.one@gmail.com', code: '012345' }))
      .toEqual({ email: 'learner.one@gmail.com', code: '012345' });
  });

  it.each(['12345', '1234567', 'abcdef', '12 345', ''])('từ chối mã %j', (code) => {
    expect(verifyEmailRequestSchema.safeParse({ email: 'learner.one@gmail.com', code }).success).toBe(false);
  });

  it('phản hồi xác minh chứa token 64 ký tự hex', () => {
    expect(verificationResponseSchema.parse({ verificationToken: token })).toEqual({ verificationToken: token });
    expect(verificationResponseSchema.safeParse({ verificationToken: 'abc' }).success).toBe(false);
  });

  it('yêu cầu gửi lại chỉ cần email gmail', () => {
    expect(resendVerificationSchema.parse({ email: 'learner.one@gmail.com' })).toEqual({ email: 'learner.one@gmail.com' });
    expect(resendVerificationSchema.safeParse({ email: 'learner@example.com' }).success).toBe(false);
  });
});

describe('yêu cầu hoàn tất đăng ký bằng mật khẩu', () => {
  it('nhận email, token, mật khẩu hợp lệ và đồng ý quyền riêng tư', () => {
    expect(completeRegistrationSchema.parse({
      email: 'learner.one@gmail.com', verificationToken: token, password, consent: true,
    })).toEqual({ email: 'learner.one@gmail.com', verificationToken: token, password, consent: true });
  });

  it('bắt buộc đồng ý quyền riêng tư', () => {
    expect(completeRegistrationSchema.safeParse({
      email: 'learner.one@gmail.com', verificationToken: token, password,
    }).success).toBe(false);
    expect(completeRegistrationSchema.safeParse({
      email: 'learner.one@gmail.com', verificationToken: token, password, consent: false,
    }).success).toBe(false);
  });

  it('dùng lại quy tắc mật khẩu 15–128 ký tự', () => {
    expect(completeRegistrationSchema.safeParse({
      email: 'a@gmail.com', verificationToken: token, password: 'x'.repeat(14), consent: true,
    }).success).toBe(false);
    expect(completeRegistrationSchema.safeParse({
      email: 'a@gmail.com', verificationToken: token, password: 'x'.repeat(129), consent: true,
    }).success).toBe(false);
  });

  it('không nhận trường lạ', () => {
    expect(completeRegistrationSchema.safeParse({
      email: 'learner.one@gmail.com', verificationToken: token, password, consent: true, username: 'learner_one',
    }).success).toBe(false);
  });
});

describe('đăng nhập bằng email hoặc tên tài khoản', () => {
  it.each(['learner_a', 'learner.one@gmail.com'])('nhận %s', (identifier) => {
    expect(loginRequestSchema.parse({ identifier, password })).toEqual({ identifier, password });
  });

  it('không nhận trường username cũ', () => {
    expect(loginRequestSchema.safeParse({ username: 'learner_a', password }).success).toBe(false);
  });

  it.each(['', '   ', 'a'.repeat(255)])('từ chối định danh %j', (identifier) => {
    expect(loginRequestSchema.safeParse({ identifier, password }).success).toBe(false);
  });
});

describe('hồ sơ phiên với tên tài khoản là email', () => {
  it('nhận tên tài khoản cũ và email đã đăng ký', () => {
    const base = {
      user: { id: '00000000-0000-4000-8000-000000000001', createdAt: '2026-11-21T00:00:00.000Z', autoDifficulty: true },
      expiresAt: '2026-11-21T08:00:00.000Z',
    };
    expect(sessionResponseSchema.parse({ ...base, user: { ...base.user, username: 'learner_a' } }).user.username)
      .toBe('learner_a');
    expect(sessionResponseSchema.parse({ ...base, user: { ...base.user, username: 'learner.one@gmail.com' } }).user.username)
      .toBe('learner.one@gmail.com');
  });
});
