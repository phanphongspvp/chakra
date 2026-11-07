import { PrismaClient } from '@prisma/client';

export type Database = PrismaClient;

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

// Giữ giới hạn 5 kết nối như pool pg trước đây; không ghi đè nếu URL đã có connection_limit.
export function prismaUrl(value: string | undefined): string {
  const url = new URL(databaseUrl(value));
  if (!url.searchParams.has('connection_limit')) url.searchParams.set('connection_limit', '5');
  return url.href;
}

export async function openDatabase(value: string | undefined): Promise<Database> {
  const client = new PrismaClient({ datasourceUrl: prismaUrl(value) });
  try {
    await client.$queryRaw`SELECT 1`;
    return client;
  } catch {
    await client.$disconnect().catch(() => undefined);
    throw new Error('Không thể kết nối PostgreSQL. Kiểm tra cấu hình và dịch vụ cơ sở dữ liệu.');
  }
}
