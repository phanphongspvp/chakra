import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { PrismaClient } from '@prisma/client';
import { databaseUrl, prismaUrl } from './database.js';
import {
  BASELINE, MigrationError, legacyColumnProblems, migrationUrl, planMigration, type ColumnRow,
} from './migrate-plan.js';

const appRoot = fileURLToPath(new URL('../../', import.meta.url));

type Stdio = 'inherit' | 'pipe';

export function runPrisma(args: string[], databaseUrl: string, stdio: Stdio = 'inherit') {
  execFileSync(process.execPath, [`${appRoot}node_modules/prisma/build/index.js`, ...args], {
    cwd: appRoot,
    // Luôn truyền đúng database đích; không dựa vào biến môi trường có thể trỏ nơi khác.
    env: { ...process.env, DATABASE_URL: databaseUrl },
    stdio,
  });
}

// Chạy migration theo trạng thái database đích:
// - đã có lịch sử Prisma: deploy bình thường;
// - database trống: baseline và session_locks tạo toàn bộ schema;
// - database cũ của node-pg-migrate: kiểm tra đủ bảng VÀ đúng cột, rồi mới ghi nhận baseline.
// Trạng thái nào khác đều dừng thay vì tự sửa, để không đánh dấu baseline sai.
export async function migrateDatabase(
  value: string | undefined,
  options: { stdio?: Stdio; directUrl?: string | undefined } = {},
) {
  const stdio = options.stdio ?? 'inherit';
  let url: string;
  try {
    url = migrationUrl(databaseUrl(value), options.directUrl);
  } catch (error) {
    throw error instanceof MigrationError ? error : new MigrationError((error as Error).message);
  }
  const client = new PrismaClient({ datasourceUrl: prismaUrl(url) });
  try {
    const rows = await client.$queryRaw<{ table_name: string }[]>`
      SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'`;
    const plan = planMigration(new Set(rows.map((row) => row.table_name)));
    if (plan === 'legacy') {
      const columns = await client.$queryRaw<ColumnRow[]>`
        SELECT table_name, column_name FROM information_schema.columns WHERE table_schema = 'public'`;
      const problems = legacyColumnProblems(columns);
      if (problems.length) {
        throw new MigrationError(
          `Schema cũ không khớp baseline (${problems.join('; ')}). Hãy kiểm tra thủ công trước khi chạy lại.`);
      }
      // Database đang chạy node-pg-migrate: ghi nhận baseline mà không chạy lại DDL.
      runPrisma(['migrate', 'resolve', '--applied', BASELINE], url, stdio);
    }
    runPrisma(['migrate', 'deploy'], url, stdio);
  } finally {
    await client.$disconnect();
  }
}
