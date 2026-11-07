import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { PrismaClient } from '@prisma/client';
import { databaseUrl, prismaUrl } from './database.js';

const LEGACY_TABLES = [
  'auth_sessions', 'conversation_turns', 'conversations', 'llm_usage',
  'stt_usage', 'tts_usage', 'user_accounts', 'users',
];
const BASELINE = '20261107000000_baseline';
const appRoot = fileURLToPath(new URL('../../', import.meta.url));

function runPrisma(args: string[]) {
  execFileSync(process.execPath, [`${appRoot}node_modules/prisma/build/index.js`, ...args], {
    cwd: appRoot,
    env: process.env,
    stdio: 'inherit',
  });
}

async function main() {
  const url = databaseUrl(process.env.DATABASE_URL);
  const client = new PrismaClient({ datasourceUrl: prismaUrl(url) });
  try {
    const rows = await client.$queryRaw<{ table_name: string }[]>`
      SELECT table_name FROM information_schema.tables WHERE table_schema = 'public'`;
    const tables = new Set(rows.map((row) => row.table_name));
    if (tables.has('_prisma_migrations')) {
      runPrisma(['migrate', 'deploy']);
      return;
    }
    if (!tables.has('users')) {
      // Database trống: baseline tạo toàn bộ schema, sau đó session_locks.
      runPrisma(['migrate', 'deploy']);
      return;
    }
    const missing = LEGACY_TABLES.filter((table) => !tables.has(table));
    if (missing.length || !tables.has('pgmigrations') || tables.has('session_locks')) {
      throw new Error('Schema cũ không khớp để tự động baseline. Hãy kiểm tra thủ công.');
    }
    // Database đang chạy phiên bản node-pg-migrate: ghi nhận baseline mà không chạy lại DDL.
    runPrisma(['migrate', 'resolve', '--applied', BASELINE]);
    runPrisma(['migrate', 'deploy']);
  } finally {
    await client.$disconnect();
  }
}

try {
  await main();
} catch {
  console.error('Migration thất bại. Kiểm tra kết nối, schema và lịch sử Prisma trên cơ sở dữ liệu đích.');
  process.exitCode = 1;
}
