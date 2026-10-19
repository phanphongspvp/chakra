import { describe, expect, it } from 'vitest';
import { databaseUrl, openDatabase } from './database.js';

describe('cấu hình PostgreSQL', () => {
  it.each([undefined, '', 'secret-value', 'https://user:secret@localhost/db', 'postgres://localhost/']) (
    'từ chối cấu hình không hợp lệ mà không lộ giá trị', async (value) => {
      expect(() => databaseUrl(value)).toThrow('DATABASE_URL phải là URL PostgreSQL có tên cơ sở dữ liệu.');
      await expect(openDatabase(value)).rejects.toThrow('DATABASE_URL phải là URL PostgreSQL có tên cơ sở dữ liệu.');
    },
  );
});
