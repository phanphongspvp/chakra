import { randomUUID } from 'node:crypto';
import { cp, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';
import { databaseUrl, openDatabase } from './database.js';
import { migrate, migrationsDirectory } from './migrate.js';
import { createUser, findUserById } from './users.js';

// Chỉ tạo/xóa database có tên ngẫu nhiên của lần chạy này; không dọn database đầu vào.
const testUrl = new URL(databaseUrl(process.env.TEST_DATABASE_URL));
if (!testUrl.pathname.endsWith('_test')) {
  throw new Error('TEST_DATABASE_URL phải trỏ tới database có hậu tố _test.');
}
const databaseName = `chakra_test_${randomUUID().replaceAll('-', '')}`;
const isolatedUrl = new URL(testUrl);
isolatedUrl.pathname = `/${databaseName}`;

describe('PostgreSQL thật và migration', () => {
  let admin: Pool;
  let database: Pool;
  let directory: string;
  let created = false;

  beforeAll(async () => {
    admin = await openDatabase(testUrl.href);
    await admin.query(`CREATE DATABASE "${databaseName}"`);
    created = true;
    directory = await mkdtemp(join(tmpdir(), 'chakra-migrations-'));
    await cp(migrationsDirectory, directory, { recursive: true,
      filter: (source) => !source.endsWith('.sql') || source.endsWith('1792368000000_create-users.sql'),
    });
    const applied = await migrate(isolatedUrl.href, directory);
    expect(applied).toHaveLength(1);
    database = await openDatabase(isolatedUrl.href);
    const existingUser = await createUser(database);
    await cp(join(migrationsDirectory, '1792400000000_private-login.sql'), join(directory, '1792400000000_private-login.sql'));
    expect(await migrate(isolatedUrl.href, directory)).toHaveLength(1);
    expect(await findUserById(database, existingUser.id)).toEqual(existingUser);
  }, 15000);

  afterAll(async () => {
    await database?.end();
    try {
      if (created) await admin.query(`DROP DATABASE "${databaseName}" WITH (FORCE)`);
    } finally {
      await admin?.end();
      if (directory) await rm(directory, { recursive: true, force: true });
    }
  });

  it('lưu người dùng có UUID và thời điểm, đọc lại theo id, trả null khi không tồn tại', async () => {
    const user = await createUser(database);
    expect(user.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(user.createdAt).toBeInstanceOf(Date);
    expect(user.updatedAt).toEqual(user.createdAt);
    expect(await findUserById(database, user.id)).toEqual(user);
    expect(await findUserById(database, randomUUID())).toBeNull();
  });

  it('PostgreSQL cưỡng chế khóa chính, NOT NULL, kiểu UUID và thứ tự thời điểm', async () => {
    const user = await createUser(database);
    await expect(database.query('INSERT INTO users (id) VALUES ($1)', [user.id]))
      .rejects.toMatchObject({ code: '23505' });
    await expect(database.query('INSERT INTO users (created_at) VALUES (NULL)'))
      .rejects.toMatchObject({ code: '23502' });
    await expect(database.query("INSERT INTO users (id) VALUES ('invalid')"))
      .rejects.toMatchObject({ code: '22P02' });
    await expect(database.query("UPDATE users SET updated_at = created_at - interval '1 second' WHERE id = $1", [user.id]))
      .rejects.toMatchObject({ code: '23514' });
  });

  it('chạy lại migration không đổi dữ liệu hoặc lịch sử đã áp dụng', async () => {
    const users = await database.query('SELECT * FROM users ORDER BY id');
    const history = await database.query('SELECT * FROM pgmigrations ORDER BY id');
    expect(await migrate(isolatedUrl.href, directory)).toHaveLength(0);
    expect((await database.query('SELECT * FROM users ORDER BY id')).rows).toEqual(users.rows);
    expect((await database.query('SELECT * FROM pgmigrations ORDER BY id')).rows).toEqual(history.rows);
  });

  it('nâng cấp schema có dữ liệu bằng migration kế tiếp mà vẫn giữ người dùng', async () => {
    const user = await createUser(database);
    // Migration thử chỉ ở thư mục tạm, không thêm trường nghiệp vụ vào sản phẩm.
    await writeFile(join(directory, '1792400000001_comment-users.sql'),
      "-- Up Migration\nCOMMENT ON TABLE users IS 'upgrade-test';\n-- Down Migration\nCOMMENT ON TABLE users IS NULL;\n");
    expect(await migrate(isolatedUrl.href, directory)).toHaveLength(1);
    expect(await findUserById(database, user.id)).toEqual(user);
    expect((await database.query("SELECT obj_description('users'::regclass) AS comment")).rows)
      .toEqual([{ comment: 'upgrade-test' }]);
    expect(await migrate(isolatedUrl.href, directory)).toHaveLength(0);
  });

  it('migration lỗi rollback cả thay đổi schema và không ghi lịch sử thành công', async () => {
    const invalidFile = join(directory, '1792400000002_failure.sql');
    await writeFile(invalidFile,
      "-- Up Migration\nCOMMENT ON TABLE users IS 'must-rollback';\nSELECT * FROM missing_table;\n");
    try {
      await expect(migrate(isolatedUrl.href, directory)).rejects.toThrow('Migration thất bại.');
      expect((await database.query("SELECT obj_description('users'::regclass) AS comment")).rows)
        .toEqual([{ comment: 'upgrade-test' }]);
      expect((await database.query('SELECT count(*)::int AS count FROM pgmigrations')).rows)
        .toEqual([{ count: 3 }]);
    } finally {
      await rm(invalidFile);
    }
  });

  it('đóng Fastify đóng pool; mở kết nối mới vẫn đọc được dữ liệu', async () => {
    const user = await createUser(database);
    const pool = database;
    const app = buildApp({}, pool);
    await app.ready();
    await app.close();
    database = await openDatabase(isolatedUrl.href);
    await expect(pool.query('SELECT 1')).rejects.toThrow();
    expect(await findUserById(database, user.id)).toEqual(user);
  });

  it('lỗi xác thực và migration không làm lộ thông tin đăng nhập', async () => {
    const invalid = new URL(isolatedUrl);
    invalid.password = 'fake-secret-that-must-not-be-logged';
    await expect(openDatabase(invalid.href)).rejects.toThrow(
      'Không thể kết nối PostgreSQL. Kiểm tra cấu hình và dịch vụ cơ sở dữ liệu.',
    );
    await expect(migrate(invalid.href, directory)).rejects.toThrow(
      'Migration thất bại. Kiểm tra kết nối, SQL và lịch sử pgmigrations trên cơ sở dữ liệu đích.',
    );
  });
});
