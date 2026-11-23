import { fakeEmailProvider, resendEmailProvider, type EmailProvider } from './provider.js';

// Chọn nhà cung cấp email từ biến môi trường, dùng chung cho API (OTP) và cron nhắc học.
// Mặc định fake: không gửi thật, không cần khóa. Không ghi giá trị khóa vào log.
export function emailProviderKind(env: NodeJS.ProcessEnv = process.env): 'fake' | 'resend' {
  const name = env.EMAIL_PROVIDER ?? 'fake';
  if (name !== 'fake' && name !== 'resend') throw new Error('EMAIL_PROVIDER chỉ nhận fake hoặc resend.');
  return name;
}

export function emailProviderFromEnv(env: NodeJS.ProcessEnv = process.env): EmailProvider {
  if (emailProviderKind(env) === 'fake') return fakeEmailProvider();
  const apiKey = env.RESEND_API_KEY;
  if (!apiKey) throw new Error('Thiếu RESEND_API_KEY để gửi email.');
  return resendEmailProvider({
    apiKey,
    from: env.REMINDER_FROM ?? 'AI Speaking Companion <noreply@notify.fanfong.cloud>',
  });
}
