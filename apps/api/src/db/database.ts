import pg from 'pg';

export function databaseUrl(value: string | undefined): string {
  try {
    if (!value) throw new Error();
    const url = new URL(value);
    if (!['postgres:', 'postgresql:'].includes(url.protocol) || !url.hostname || url.pathname.length < 2) {
      throw new Error();
    }
    return value;
  } catch {
    throw new Error('DATABASE_URL phải là URL PostgreSQL có tên cơ sở dữ liệu.');
  }
}

export async function openDatabase(value: string | undefined, onError: () => void = () => {}) {
  const pool = new pg.Pool({
    connectionString: databaseUrl(value),
    max: 5,
    connectionTimeoutMillis: 5000,
    application_name: 'chakra-api',
  });
  pool.on('error', onError);
  try {
    await pool.query('SELECT 1');
    return pool;
  } catch {
    await pool.end();
    throw new Error('Không thể kết nối PostgreSQL. Kiểm tra cấu hình và dịch vụ cơ sở dữ liệu.');
  }
}
