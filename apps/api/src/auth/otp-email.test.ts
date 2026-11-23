import { describe, expect, it } from 'vitest';
import { buildOtpMessage } from './otp-email.js';

describe('thư xác minh email', () => {
  it('chứa mã 6 chữ số và thời hạn, không kèm header huỷ đăng ký', () => {
    const message = buildOtpMessage({ to: 'learner@gmail.com', code: '012345', minutes: 10 });

    expect(message.to).toBe('learner@gmail.com');
    expect(message.subject).toContain('xác minh');
    expect(message.text).toContain('012345');
    expect(message.text).toContain('10 phút');
    expect(message.html).toContain('012345');
    expect(message.headers).toBeUndefined();
    expect(JSON.stringify(message)).not.toContain('unsubscribe');
  });

  it('không chứa dữ liệu học tập hay mật khẩu', () => {
    const message = buildOtpMessage({ to: 'learner@gmail.com', code: '123456', minutes: 10 });
    expect(JSON.stringify(message)).not.toMatch(/bản chép lời|ghi chú|chủ đề|mật khẩu/i);
  });
});
