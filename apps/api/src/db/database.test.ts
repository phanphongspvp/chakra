import { describe, expect, it } from 'vitest';
import { databaseUrl, openDatabase, prismaUrl } from './database.js';

describe('cấu hình PostgreSQL', () => {
  it.each([undefined, '', 'secret-value', 'https://user:secret@localhost/db', 'postgres://localhost/']) (
    'từ chối cấu hình không hợp lệ mà không lộ giá trị', async (value) => {
      expect(() => databaseUrl(value)).toThrow('DATABASE_URL phải là URL PostgreSQL có tên cơ sở dữ liệu.');
      await expect(openDatabase(value)).rejects.toThrow('DATABASE_URL phải là URL PostgreSQL có tên cơ sở dữ liệu.');
    },
  );

  it('thêm connection_limit=5 nhưng giữ tham số sẵn có và không ghi đè giới hạn đã đặt', () => {
    const plain = new URL(prismaUrl('postgres://user:pass@localhost:5432/chakra'));
    expect(plain.searchParams.get('connection_limit')).toBe('5');
    const ssl = new URL(prismaUrl('postgres://user:pass@localhost:5432/chakra?sslmode=require'));
    expect(ssl.searchParams.get('sslmode')).toBe('require');
    expect(ssl.searchParams.get('connection_limit')).toBe('5');
    const explicit = new URL(prismaUrl('postgres://user:pass@localhost:5432/chakra?connection_limit=2'));
    expect(explicit.searchParams.get('connection_limit')).toBe('2');
  });
});
