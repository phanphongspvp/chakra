import { MigrationError, migrationErrorMessage, prismaErrorCode } from './migrate-plan.js';
import { migrateDatabase } from './migrate-run.js';

try {
  await migrateDatabase(process.env.DATABASE_URL, { directUrl: process.env.DIRECT_URL });
} catch (error) {
  console.error('Migration thất bại. Kiểm tra kết nối, schema và lịch sử Prisma trên cơ sở dữ liệu đích.');
  // Chỉ in lý do wrapper tự kiểm tra; lỗi thô của thư viện có thể chứa cấu hình kết nối.
  if (error instanceof MigrationError) console.error(error.message);
  // Mã lỗi Prisma (P1001, P1000, ...) và thông điệp đã che URL: đủ để chẩn đoán, không lộ mật khẩu.
  const code = prismaErrorCode(error);
  if (code) console.error(`Mã lỗi Prisma: ${code}.`);
  const reason = migrationErrorMessage(error);
  if (reason) console.error(reason);
  process.exitCode = 1;
}
