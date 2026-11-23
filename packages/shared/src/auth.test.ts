import { describe, expect, it } from 'vitest';
import { loginRequestSchema, passwordSchema, usernameSchema } from './index.js';

describe('hợp đồng đăng nhập', () => {
  it('chuẩn hóa định danh (tên tài khoản hoặc email) và giữ nguyên mật khẩu', () => {
    expect(loginRequestSchema.parse({ identifier: ' Learner_A ', password: 'a-fake-password-12345' }))
      .toEqual({ identifier: 'learner_a', password: 'a-fake-password-12345' });
    expect(loginRequestSchema.parse({ identifier: ' Learner@Gmail.com ', password: 'a-fake-password-12345' }))
      .toEqual({ identifier: 'learner@gmail.com', password: 'a-fake-password-12345' });
  });
  it('từ chối userId thêm từ client, định danh không hợp lệ và mật khẩu ngoài giới hạn', () => {
    expect(loginRequestSchema.safeParse({ identifier: 'learner_a', password: 'a-fake-password-12345', userId: 'other-user' }).success).toBe(false);
    expect(loginRequestSchema.safeParse({ identifier: '   ', password: 'a-fake-password-12345' }).success).toBe(false);
    expect(usernameSchema.safeParse('a@b.com').success).toBe(false);
    expect(passwordSchema.safeParse('short').success).toBe(false);
    expect(passwordSchema.safeParse('a'.repeat(129)).success).toBe(false);
  });
});
