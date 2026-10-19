import { fileURLToPath } from 'node:url';
import { runner } from 'node-pg-migrate';
import { databaseUrl } from './database.js';

export const migrationsDirectory = fileURLToPath(new URL('../../migrations/', import.meta.url));

export async function migrate(value: string | undefined, dir = migrationsDirectory) {
  try {
    return await runner({
      databaseUrl: { connectionString: databaseUrl(value), connectionTimeoutMillis: 5000 },
      dir,
      direction: 'up',
      migrationsTable: 'pgmigrations',
      singleTransaction: true,
      logger: { info() {}, warn() {}, error() {} },
    });
  } catch {
    throw new Error('Migration thất bại. Kiểm tra kết nối, SQL và lịch sử pgmigrations trên cơ sở dữ liệu đích.');
  }
}
