import { describe, expect, it } from 'vitest';
import { loginRequestSchema, passwordSchema, usernameSchema } from './index.js';

describe('hợp đồng đăng nhập', () => {
  it('chuẩn hóa tên và giữ nguyên mật khẩu', () => {
    expect(loginRequestSchema.parse({ username: ' Learner_A ', password: 'a-fake-password-12345' }))
      .toEqual({ username: 'learner_a', password: 'a-fake-password-12345' });
  });
  it('từ chối userId thêm từ client, tên không hợp lệ và mật khẩu ngoài giới hạn', () => {
    expect(loginRequestSchema.safeParse({ username: 'learner_a', password: 'a-fake-password-12345', userId: 'other-user' }).success).toBe(false);
    expect(usernameSchema.safeParse('a@b.com').success).toBe(false);
    expect(passwordSchema.safeParse('short').success).toBe(false);
    expect(passwordSchema.safeParse('a'.repeat(129)).success).toBe(false);
  });
});
