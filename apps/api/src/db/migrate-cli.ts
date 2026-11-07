import { MigrationError } from './migrate-plan.js';
import { migrateDatabase } from './migrate-run.js';

try {
  await migrateDatabase(process.env.DATABASE_URL, { directUrl: process.env.DIRECT_URL });
} catch (error) {
  console.error('Migration thất bại. Kiểm tra kết nối, schema và lịch sử Prisma trên cơ sở dữ liệu đích.');
  // Chỉ in lý do wrapper tự kiểm tra; lỗi thô của thư viện có thể chứa cấu hình kết nối.
  if (error instanceof MigrationError) console.error(error.message);
  process.exitCode = 1;
}
