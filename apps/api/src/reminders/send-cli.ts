import { authConfig } from '../auth/config.js';
import { openDatabase } from '../db/database.js';
import { publicApiUrl } from './config.js';
import { fakeReminderProvider, resendReminderProvider, type ReminderEmailProvider } from './provider.js';
import { sendDueReminders } from './service.js';

// Chạy bởi cron trên VPS (xem docs/runbooks/email-reminders.md). Chỉ in số đếm,
// không in email, token hay nội dung thư.
function provider(): ReminderEmailProvider {
  const name = process.env.EMAIL_PROVIDER ?? 'fake';
  if (name === 'fake') {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('EMAIL_PROVIDER=fake không gửi thật; đặt resend và RESEND_API_KEY trên production.');
    }
    return fakeReminderProvider();
  }
  if (name !== 'resend') throw new Error('EMAIL_PROVIDER chỉ nhận fake hoặc resend.');
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) throw new Error('Thiếu RESEND_API_KEY để gửi email nhắc học.');
  return resendReminderProvider({
    apiKey,
    from: process.env.REMINDER_FROM ?? 'AI Speaking Companion <noreply@notify.fanfong.cloud>',
  });
}

const database = await openDatabase(process.env.DATABASE_URL);
try {
  const result = await sendDueReminders({
    database,
    provider: provider(),
    appUrl: `${authConfig().origin}/practice`,
    publicApiUrl: publicApiUrl(process.env.PUBLIC_API_URL),
  });
  console.info(JSON.stringify(result));
} catch {
  console.error('Bộ gửi nhắc học thất bại. Kiểm tra cấu hình email, APP_ORIGIN, PUBLIC_API_URL và kết nối.');
  process.exitCode = 1;
} finally {
  await database.$disconnect();
}
