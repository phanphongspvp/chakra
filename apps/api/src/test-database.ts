import { execFileSync } from 'node:child_process';
import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import type { Pool } from 'pg';

const apiRoot = fileURLToPath(new URL('../', import.meta.url));

export const BASELINE_MIGRATION = '20261107000000_baseline';

export function prismaCli(args: string[], databaseUrl: string) {
  execFileSync(process.execPath, ['node_modules/prisma/build/index.js', ...args], {
    cwd: apiRoot,
    env: { ...process.env, DATABASE_URL: databaseUrl },
    stdio: 'pipe',
    timeout: 30000,
  });
}

export function migratePrisma(databaseUrl: string) {
  prismaCli(['migrate', 'deploy', '--schema=prisma/schema.prisma'], databaseUrl);
}

export function resolveBaseline(databaseUrl: string) {
  prismaCli(['migrate', 'resolve', '--schema=prisma/schema.prisma', '--applied', BASELINE_MIGRATION], databaseUrl);
}

export function createAdminPool(databaseUrl: string): Pool {
  const pool = new pg.Pool({ connectionString: databaseUrl, max: 2 });
  // Khi xóa database tạm, PostgreSQL có thể đóng kết nối idle trước khi pool.end() xong.
  // Đây là kết nối chỉ dùng cho kiểm thử; không để lỗi teardown làm hỏng kết quả.
  pool.on('error', () => undefined);
  return pool;
}

export function isolatedUrl(base: string, name: string) {
  const url = new URL(base);
  url.pathname = `/${name}`;
  return url;
}

// Chỉ dùng cho kiểm thử nâng cấp: dựng lại schema cũ từ 9 migration SQL.
export async function applyLegacyMigrations(database: Pool) {
  const directory = join(apiRoot, 'migrations');
  const files = (await readdir(directory)).filter((file) => file.endsWith('.sql')).sort();
  for (const file of files) {
    const sql = await readFile(join(directory, file), 'utf8');
    const up = sql.split(/^-- Down Migration/m)[0];
    if (!up) throw new Error(`Migration ${file} không có phần Up.`);
    await database.query(up);
  }
}
