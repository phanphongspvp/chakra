import { userIdSchema } from '@companion/shared';
import { openDatabase } from '../db/database.js';
import { provisionAccount, disableAccount, setAccountEmail } from './accounts.js';

let database: Awaited<ReturnType<typeof openDatabase>> | undefined;
try {
  const [action, username, third, ...extra] = process.argv.slice(2);
  if (!username || extra.length || !['create', 'disable', 'email'].includes(action ?? '')) throw new Error();
  if (action === 'create' && third && !userIdSchema.safeParse(third).success) throw new Error();
  if (action === 'disable' && third) throw new Error();
  if (action === 'email' && !third) throw new Error();
  let password = '';
  if (action === 'create') {
    if (process.stdin.isTTY) throw new Error();
    for await (const chunk of process.stdin) {
      password += String(chunk);
      if (password.length > 1024) throw new Error();
    }
  }
  database = await openDatabase(process.env.DATABASE_URL);
  if (action === 'create') {
    const id = await provisionAccount(database, username, password, third);
    console.info(`Đã cấp tài khoản cho người dùng ${id}.`);
  } else if (action === 'disable') {
    if (!await disableAccount(database, username)) throw new Error();
    console.info('Đã vô hiệu hóa tài khoản.');
  } else {
    if (!third) throw new Error();
    if (!await setAccountEmail(database, username, third)) throw new Error();
    console.info('Đã cập nhật email nhắc học.');
  }
} catch {
  console.error('Thao tác tài khoản thất bại. Kiểm tra cú pháp, tên tài khoản, mật khẩu/email, migration và kết nối.');
  process.exitCode = 1;
} finally {
  await database?.$disconnect();
}
