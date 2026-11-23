import type { EmailMessage } from '../email/provider.js';

// Thư chứa mã xác minh đăng ký. Không kèm header huỷ đăng ký: đây không phải
// thư nhắc học (CHAKRA-134) và người nhận chưa có tài khoản để huỷ.
export function buildOtpMessage({ to, code, minutes }: {
  to: string;
  code: string;
  minutes: number;
}): EmailMessage {
  const text = [
    'Chào bạn,',
    '',
    `Mã xác minh email của bạn là ${code}.`,
    `Mã có hiệu lực trong ${minutes} phút và chỉ dùng được một lần.`,
    '',
    'Nếu bạn không yêu cầu tạo tài khoản, hãy bỏ qua email này.',
  ].join('\n');
  const html = [
    '<!doctype html><html lang="vi"><body>',
    '<p>Chào bạn,</p>',
    `<p>Mã xác minh email của bạn là <strong>${code}</strong>.</p>`,
    `<p>Mã có hiệu lực trong ${minutes} phút và chỉ dùng được một lần.</p>`,
    '<p>Nếu bạn không yêu cầu tạo tài khoản, hãy bỏ qua email này.</p>',
    '</body></html>',
  ].join('');
  return { to, subject: 'Mã xác minh email của bạn', text, html };
}
