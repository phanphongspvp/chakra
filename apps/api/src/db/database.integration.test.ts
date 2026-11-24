import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { databaseUrl, openDatabase } from './database.js';
import { acquireSessionLock, releaseSessionLock } from './session-locks.js';
import { createUser, findUserById } from './users.js';
import { migrateDatabase } from './migrate-run.js';
import {
  BASELINE_MIGRATION, applyLegacyMigrations, createAdminPool, isolatedUrl, migratePrisma, prismaCli,
} from '../test-database.js';

const base = new URL(databaseUrl(process.env.TEST_DATABASE_URL));
if (!base.pathname.endsWith('_test')) throw new Error('TEST_DATABASE_URL phải có hậu tố _test.');
const suffix = randomUUID().replaceAll('-', '');
const emptyName = `chakra_prisma_empty_${suffix}`;
const upgradeName = `chakra_prisma_upgrade_${suffix}`;
const mismatchName = `chakra_prisma_mismatch_${suffix}`;
const emptyUrl = isolatedUrl(base.href, emptyName).href;
const upgradeUrl = isolatedUrl(base.href, upgradeName).href;
const mismatchUrl = isolatedUrl(base.href, mismatchName).href;

const tableNames = [
  'auth_sessions', 'conversation_feedback', 'conversation_notes', 'conversation_translations', 'conversation_turns',
  'conversations', 'feedback_speech_usage',
  'llm_usage', 'pending_registrations', 'registration_throttles', 'session_locks', 'stt_usage', 'tts_usage',
  'user_accounts', 'users',
];

// Dữ liệu giả dựng trước khi nâng cấp: dùng để chắc chắn baseline không đụng tới dữ liệu thật.
async function seedLegacyData(sql: Pool) {
  await sql.query(`
    INSERT INTO users (id, created_at, updated_at) VALUES
      ('00000000-0000-4000-8000-000000000001', '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z');
    INSERT INTO user_accounts (user_id, username, password_hash, active) VALUES
      ('00000000-0000-4000-8000-000000000001', 'phase1_existing', 'test-hash', true);
    INSERT INTO conversations (id, user_id, topic, topic_title) VALUES
      ('00000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000001', 'daily-routine', 'Daily routine'),
      ('00000000-0000-4000-8000-000000000004', '00000000-0000-4000-8000-000000000001', 'work-and-study', 'Work and study');
    INSERT INTO conversation_turns (session_id, turn_id, input, status, answer) VALUES
      ('00000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000003', 'Hello', 'replied', 'Hi');
    INSERT INTO llm_usage (user_id, session_id, turn_id, reserved_tokens, used_tokens) VALUES
      ('00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000003', 10, 5);
    INSERT INTO stt_usage (session_id, turn_id, user_id, status, bytes) VALUES
      ('00000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000001', 'done', 100);
    INSERT INTO tts_usage (session_id, turn_id, user_id, status, characters, file_name, expires_at) VALUES
      ('00000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000001', 'done', 10, 'phase1.wav', '2027-01-01T00:00:00Z');
  `);
}

describe('Prisma baseline trên PostgreSQL thật', () => {
  let admin: Pool;
  let emptySql: Pool;
  let upgradeSql: Pool;
  let mismatchSql: Pool;
  let emptyDatabase: Awaited<ReturnType<typeof openDatabase>>;
  let upgradeDatabase: Awaited<ReturnType<typeof openDatabase>>;
  let emptyCreated = false;
  let upgradeCreated = false;
  let mismatchCreated = false;

  beforeAll(async () => {
    admin = createAdminPool(base.href);
    await admin.query(`CREATE DATABASE "${emptyName}"`);
    emptyCreated = true;
    await admin.query(`CREATE DATABASE "${upgradeName}"`);
    upgradeCreated = true;
    await admin.query(`CREATE DATABASE "${mismatchName}"`);
    mismatchCreated = true;

    await migrateDatabase(emptyUrl, { stdio: 'pipe' });
    emptyDatabase = await openDatabase(emptyUrl);
    emptySql = createAdminPool(emptyUrl);

    upgradeSql = createAdminPool(upgradeUrl);
    await applyLegacyMigrations(upgradeSql);
    await upgradeSql.query('CREATE TABLE pgmigrations (id serial PRIMARY KEY, name varchar(255) NOT NULL, run_on timestamp NOT NULL)');
    await upgradeSql.query("INSERT INTO pgmigrations (name, run_on) VALUES ('1793068800000_daily-topic-title', CURRENT_TIMESTAMP)");
    await seedLegacyData(upgradeSql);
    await migrateDatabase(upgradeUrl, { stdio: 'pipe' });
    upgradeDatabase = await openDatabase(upgradeUrl);

    // Database cũ nhưng thiếu cột của migration cuối: đủ 8 bảng nên nếu chỉ kiểm tra tên bảng
    // thì wrapper sẽ ghi nhận baseline sai.
    mismatchSql = createAdminPool(mismatchUrl);
    await applyLegacyMigrations(mismatchSql);
    await mismatchSql.query('CREATE TABLE pgmigrations (id serial PRIMARY KEY, name varchar(255) NOT NULL, run_on timestamp NOT NULL)');
    await mismatchSql.query('ALTER TABLE conversations DROP COLUMN topic_title');
  }, 120000);

  afterAll(async () => {
    await emptyDatabase?.$disconnect();
    await upgradeDatabase?.$disconnect();
    await emptySql?.end();
    await upgradeSql?.end();
    await mismatchSql?.end();
    try {
      if (emptyCreated) await admin.query(`DROP DATABASE "${emptyName}" WITH (FORCE)`);
      if (upgradeCreated) await admin.query(`DROP DATABASE "${upgradeName}" WITH (FORCE)`);
      if (mismatchCreated) await admin.query(`DROP DATABASE "${mismatchName}" WITH (FORCE)`);
    } finally {
      await admin?.end();
    }
  });

  it('database trống nhận đủ bảng, lịch sử Prisma và session_locks', async () => {
    const rows = await emptySql.query<{ table_name: string }>(
      "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' ORDER BY table_name");
    expect(rows.rows.map((row) => row.table_name)).toEqual(expect.arrayContaining(tableNames));
    const history = await emptySql.query<{ n: number }>('SELECT count(*)::int AS n FROM "_prisma_migrations"');
    expect(history.rows[0]!.n).toBe(14);
  });

  it('giữ CHECK constraint, partial index và identity của schema cũ', async () => {
    const indexes = await emptySql.query<{ indexdef: string }>(
      "SELECT indexdef FROM pg_indexes WHERE indexname = 'llm_usage_open_idx'");
    expect(indexes.rows[0]!.indexdef).toContain('WHERE');
    const identity = await emptySql.query<{ table_name: string; column_name: string }>(
      `SELECT table_name, column_name FROM information_schema.columns
       WHERE table_schema = 'public' AND is_identity = 'YES' ORDER BY table_name, column_name`);
    expect(identity.rows).toEqual([
      { table_name: 'conversation_turns', column_name: 'position' },
      { table_name: 'llm_usage', column_name: 'id' },
    ]);
    const checks = await emptySql.query<{ conname: string }>(
      `SELECT conname FROM pg_constraint WHERE contype = 'c'
       AND conname IN ('users_timestamps_order', 'conversation_turns_status_check', 'tts_usage_check') ORDER BY conname`);
    expect(checks.rows.map((row) => row.conname)).toEqual([
      'conversation_turns_status_check', 'tts_usage_check', 'users_timestamps_order',
    ]);
  });

  it('Prisma Client tạo/đọc người dùng và database cưỡng chế ràng buộc cũ', async () => {
    const user = await createUser(emptyDatabase);
    expect(user.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(await findUserById(emptyDatabase, user.id)).toEqual(user);
    await expect(emptySql.query('INSERT INTO users (id) VALUES ($1)', [user.id]))
      .rejects.toMatchObject({ code: '23505' });
    await expect(emptySql.query("INSERT INTO users (id) VALUES ('invalid')"))
      .rejects.toMatchObject({ code: '22P02' });
    await expect(emptySql.query("INSERT INTO user_accounts (user_id, username, password_hash) VALUES ($1, 'Bad Name', 'x')", [user.id]))
      .rejects.toMatchObject({ code: '23514' });
  });

  it('chạy lại migrate deploy không đổi dữ liệu hoặc lịch sử', async () => {
    migratePrisma(emptyUrl);
    const users = await emptySql.query('SELECT * FROM users ORDER BY id');
    const history = await emptySql.query('SELECT * FROM "_prisma_migrations" ORDER BY id');
    migratePrisma(emptyUrl);
    expect((await emptySql.query('SELECT * FROM users ORDER BY id')).rows).toEqual(users.rows);
    expect((await emptySql.query('SELECT * FROM "_prisma_migrations" ORDER BY id')).rows).toEqual(history.rows);
  }, 15000);

  it('nâng cấp database có dữ liệu: baseline được resolve, session_locks được áp dụng và dữ liệu giữ nguyên', async () => {
    expect(await upgradeDatabase.user.count()).toBe(1);
    expect(await upgradeDatabase.userAccount.count()).toBe(1);
    expect(await upgradeDatabase.conversation.count()).toBe(2);
    expect(await upgradeDatabase.conversationTurn.count()).toBe(1);
    expect(await upgradeDatabase.llmUsage.count()).toBe(1);
    expect(await upgradeDatabase.sttUsage.count()).toBe(1);
    expect(await upgradeDatabase.ttsUsage.count()).toBe(1);
    expect(await upgradeDatabase.sessionLock.count()).toBe(0);
    expect(await upgradeDatabase.conversationFeedback.count()).toBe(0);
    expect(await upgradeDatabase.conversationNote.count()).toBe(0);
    const history = await upgradeSql.query<{ migration_name: string }>(
      'SELECT migration_name FROM "_prisma_migrations" ORDER BY migration_name');
    expect(history.rows.map((row) => row.migration_name)).toEqual([
      BASELINE_MIGRATION, '20261107000100_session_locks', '20261108010000_conversation_feedback',
      '20261109020000_conversation_notes',
      '20261111010000_feedback_speech_usage',
      '20261113030000_conversation_duration',
      '20261113050000_conversation_translations',
      '20261113060000_conversation_difficulty',
      '20261113070000_comeback_duration',
      '20261118090000_auto_difficulty',
      '20261118100000_reminders',
      '20261121000000_public_registration',
      '20261123090000_registration_password_after_otp',
      '20261123120000_cefr_level',
    ]);
    // CHAKRA-149: buổi cũ nhận mức CEFR từ chủ đề, chủ đề lạ/mất dữ liệu về A1.
    const levels = await upgradeSql.query<{ id: string; level: string }>(
      'SELECT id, level FROM conversations ORDER BY id');
    expect(levels.rows).toEqual([
      { id: '00000000-0000-4000-8000-000000000002', level: 'A1' },
      { id: '00000000-0000-4000-8000-000000000004', level: 'B1' },
    ]);
    const removed = await upgradeSql.query<{ column_name: string }>(
      `SELECT column_name FROM information_schema.columns
       WHERE table_schema = 'public' AND column_name IN ('difficulty', 'auto_difficulty_hold_until', 'auto_difficulty')`);
    expect(removed.rows).toEqual([]);
    expect((await upgradeSql.query('SELECT count(*)::int AS n FROM pgmigrations')).rows[0]!.n).toBe(1);
    const next = await upgradeSql.query<{ position: string }>(
      `INSERT INTO conversation_turns (session_id, turn_id, input, status, answer)
       VALUES ('00000000-0000-4000-8000-000000000002', $1, 'Next', 'unknown', NULL) RETURNING position`,
      [randomUUID()]);
    expect(Number(next.rows[0]!.position)).toBeGreaterThan(1);
    await expect(upgradeSql.query("UPDATE conversations SET topic = 'Bad Topic' WHERE id = '00000000-0000-4000-8000-000000000002'"))
      .rejects.toMatchObject({ code: '23514' });
  });

  it('database cũ thiếu cột thì dừng trước khi ghi nhận baseline', async () => {
    await expect(migrateDatabase(mismatchUrl, { stdio: 'pipe' }))
      .rejects.toThrow(/Schema cũ không khớp baseline \(conversations thiếu cột topic_title\)/);
    const history = await mismatchSql.query<{ n: number }>(
      "SELECT count(*)::int AS n FROM information_schema.tables WHERE table_schema = 'public' AND table_name = '_prisma_migrations'");
    expect(history.rows[0]!.n).toBe(0);
  }, 30000);

  it('schema Prisma khớp lịch sử migration', async () => {
    const shadowName = `chakra_prisma_shadow_${randomUUID().replaceAll('-', '')}`;
    const shadowUrl = isolatedUrl(base.href, shadowName).href;
    await admin.query(`CREATE DATABASE "${shadowName}"`);
    try {
      const output = prismaCli([
        'migrate', 'diff', '--from-migrations', 'prisma/migrations',
        '--to-schema-datamodel', 'prisma/schema.prisma', '--shadow-database-url', shadowUrl, '--script',
      ], shadowUrl);
      // Lệch schema/migration sẽ làm Prisma sinh SQL khác; test đỏ để sửa trước khi deploy.
      expect(output.trim()).toBe('-- This is an empty migration.');
    } finally {
      await admin.query(`DROP DATABASE "${shadowName}" WITH (FORCE)`);
    }
  }, 60000);

  it('lease lock ngăn hai lần lấy khóa, nhả khóa và tự hết hạn', async () => {
    const sessionId = randomUUID();
    const first = await acquireSessionLock(emptyDatabase, sessionId, { ttlMs: 1000, waitMs: 100 });
    await expect(acquireSessionLock(emptyDatabase, sessionId, { ttlMs: 1000, waitMs: 50 }))
      .rejects.toThrow('khóa');
    await releaseSessionLock(emptyDatabase, sessionId, first);
    const second = await acquireSessionLock(emptyDatabase, sessionId, { ttlMs: 50, waitMs: 100 });
    expect(second).not.toBe(first);
    await new Promise((resolve) => setTimeout(resolve, 80));
    const third = await acquireSessionLock(emptyDatabase, sessionId, { ttlMs: 1000, waitMs: 100 });
    expect(third).not.toBe(second);
    await releaseSessionLock(emptyDatabase, sessionId, third);
  });

  it('đóng Prisma Client và từ chối cấu hình lỗi mà không lộ bí mật', async () => {
    const client = await openDatabase(emptyUrl);
    await expect(client.$disconnect()).resolves.toBeUndefined();
    const invalid = new URL(emptyUrl);
    invalid.password = 'fake-secret-that-must-not-be-logged';
    invalid.pathname = '/missing_database';
    await expect(openDatabase(invalid.href)).rejects.toThrow(
      'Không thể kết nối PostgreSQL. Kiểm tra cấu hình và dịch vụ cơ sở dữ liệu.',
    );
  });
});
