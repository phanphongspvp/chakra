import { authConfig } from '../auth/config.js';
import { openDatabase } from '../db/database.js';
import { emailProviderFromEnv, emailProviderKind } from '../email/config.js';
import { publicApiUrl } from './config.js';
import { sendDueReminders } from './service.js';

// Chạy bởi cron trên VPS (xem docs/runbooks/email-reminders.md). Chỉ in số đếm,
// không in email, token hay nội dung thư.
const database = await openDatabase(process.env.DATABASE_URL);
try {
  if (emailProviderKind() === 'fake' && process.env.NODE_ENV === 'production') {
    throw new Error('EMAIL_PROVIDER=fake không gửi thật; đặt resend và RESEND_API_KEY trên production.');
  }
  const result = await sendDueReminders({
    database,
    provider: emailProviderFromEnv(),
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
