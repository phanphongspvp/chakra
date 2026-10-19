import { migrate } from './migrate.js';

try {
  const applied = await migrate(process.env.DATABASE_URL);
  console.info(`Đã áp dụng ${applied.length} migration.`);
} catch (error) {
  console.error((error as Error).message);
  process.exitCode = 1;
}
