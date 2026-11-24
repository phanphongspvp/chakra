import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { databaseUrl } from './database.js';
import { migrateDatabase } from './migrate-run.js';
import { applyLegacyMigrations, createAdminPool, isolatedUrl } from '../test-database.js';

// Kiểm tra tương thích dữ liệu Giai đoạn 2 trên máy: dựng database nguồn theo schema cũ + dữ liệu
// giả, tạo database đích bằng Prisma, chép dữ liệu bằng INSERT, rồi kiểm tra số dòng, khóa,
// constraint và sequence. Bài này KHÔNG chạy pg_dump/psql như runbook; quy trình dump/restore
// thật được kiểm tra riêng theo docs/runbooks/supabase-cutover.md. Không dùng dữ liệu thật.
const base = new URL(databaseUrl(process.env.TEST_DATABASE_URL));
if (!base.pathname.endsWith('_test')) throw new Error('TEST_DATABASE_URL phải có hậu tố _test.');

const suffix = randomUUID().replaceAll('-', '');
const sourceName = `chakra_transfer_source_${suffix}`;
const targetName = `chakra_transfer_target_${suffix}`;
const directName = `chakra_transfer_direct_${suffix}`;
const sourceUrl = isolatedUrl(base.href, sourceName).href;
const targetUrl = isolatedUrl(base.href, targetName).href;
const directUrl = isolatedUrl(base.href, directName).href;

// Thứ tự theo phụ thuộc khóa ngoại để chép dữ liệu không vi phạm FK.
const tables = [
  'users', 'user_accounts', 'auth_sessions', 'conversations',
  'conversation_turns', 'llm_usage', 'stt_usage', 'tts_usage',
];
const seededCounts: Record<string, number> = {
  users: 2,
  user_accounts: 2,
  auth_sessions: 1,
  conversations: 2,
  conversation_turns: 3,
  llm_usage: 2,
  stt_usage: 1,
  tts_usage: 1,
};

const userA = '00000000-0000-4000-8000-000000000001';
const userB = '00000000-0000-4000-8000-000000000002';
const conversationA = '00000000-0000-4000-8000-000000000011';
const conversationB = '00000000-0000-4000-8000-000000000012';
const turnA = '00000000-0000-4000-8000-000000000021';
const turnB = '00000000-0000-4000-8000-000000000022';
const turnC = '00000000-0000-4000-8000-000000000023';

async function seedSource(sql: Pool) {
  await sql.query(`
    INSERT INTO users (id, created_at, updated_at) VALUES
      ('${userA}', '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z'),
      ('${userB}', '2026-01-02T00:00:00Z', '2026-01-03T00:00:00Z');
    INSERT INTO user_accounts (user_id, username, password_hash, active) VALUES
      ('${userA}', 'transfer_a', '$argon2id$fake-transfer-hash', true),
      ('${userB}', 'transfer_b', '$argon2id$fake-transfer-hash-2', false);
    INSERT INTO auth_sessions (token_hash, user_id, expires_at) VALUES
      (repeat('a', 64), '${userA}', '2027-01-01T00:00:00Z');
    INSERT INTO conversations (id, user_id, created_at, topic, topic_title) VALUES
      ('${conversationA}', '${userA}', '2026-02-01T00:00:00Z', 'daily-routine', 'Daily routine'),
      ('${conversationB}', '${userB}', '2026-02-02T00:00:00Z', NULL, NULL);
    INSERT INTO conversation_turns (session_id, turn_id, input, status, answer) VALUES
      ('${conversationA}', '${turnA}', 'Hello', 'replied', 'Hi'),
      ('${conversationA}', '${turnB}', 'I am fine', 'transcribed', NULL),
      ('${conversationB}', '${turnC}', 'Bye', 'unknown', NULL);
    INSERT INTO llm_usage (user_id, session_id, turn_id, day, reserved_tokens, used_tokens) VALUES
      ('${userA}', '${conversationA}', '${turnA}', '2026-02-01', 100, 40),
      ('${userA}', '${conversationA}', '${turnB}', '2026-02-01', 120, NULL);
    INSERT INTO stt_usage (session_id, turn_id, user_id, day, status, bytes) VALUES
      ('${conversationA}', '${turnB}', '${userA}', '2026-02-01', 'done', 4096);
    INSERT INTO tts_usage (session_id, turn_id, user_id, day, status, characters, file_name, expires_at) VALUES
      ('${conversationA}', '${turnA}', '${userA}', '2026-02-01', 'done', 2, 'transfer.wav', '2027-02-01T00:00:00Z');
  `);
}

// Chép dữ liệu theo thứ tự bảng để khóa ngoại hợp lệ. OVERRIDING SYSTEM VALUE giữ nguyên id/position
// như bản dump thật; sau đó sequence phải được đặt lại.
async function copyTable(source: Pool, target: Pool, table: string) {
  const { rows, fields } = await source.query(`SELECT * FROM "${table}" ORDER BY 1`);
  if (!rows.length) return;
  // Database nguồn theo schema cũ chưa có conversations.level (CHAKRA-149). Dữ liệu mẫu không có
  // chủ đề đã biết nên suy mức A1, đúng quy tắc migration cho chủ đề lạ/mất dữ liệu.
  const legacyLevel = table === 'conversations' && !fields.some((field) => field.name === 'level');
  const names = fields.map((field) => `"${field.name}"`);
  if (legacyLevel) names.push('"level"');
  const columns = names.join(', ');
  const placeholders = names.map((_, index) => `$${index + 1}`).join(', ');
  for (const row of rows) {
    const values = fields.map((field) => row[field.name]);
    if (legacyLevel) values.push('A1');
    await target.query(
      `INSERT INTO "${table}" (${columns}) OVERRIDING SYSTEM VALUE VALUES (${placeholders})`, values,
    );
  }
}

async function resetSequences(sql: Pool) {
  await sql.query(`
    SELECT setval(pg_get_serial_sequence('llm_usage', 'id'), COALESCE((SELECT max(id) FROM llm_usage), 0) + 1, false);
    SELECT setval(pg_get_serial_sequence('conversation_turns', 'position'),
                  COALESCE((SELECT max(position) FROM conversation_turns), 0) + 1, false);
  `);
}

async function countRows(sql: Pool, table: string) {
  const result = await sql.query<{ n: number }>(`SELECT count(*)::int AS n FROM "${table}"`);
  return result.rows[0]!.n;
}

describe('dữ liệu legacy chép sang database Prisma giữ số dòng, khóa và sequence', () => {
  let admin: Pool;
  let source: Pool;
  let target: Pool;
  let created: string[] = [];

  beforeAll(async () => {
    admin = createAdminPool(base.href);
    for (const name of [sourceName, targetName, directName]) {
      await admin.query(`CREATE DATABASE "${name}"`);
      created = created.concat(name);
    }
    source = createAdminPool(sourceUrl);
    await applyLegacyMigrations(source);
    await source.query('CREATE TABLE pgmigrations (id serial PRIMARY KEY, name varchar(255) NOT NULL, run_on timestamp NOT NULL)');
    await seedSource(source);

    await migrateDatabase(targetUrl, { stdio: 'pipe' });
    target = createAdminPool(targetUrl);
  }, 120000);

  afterAll(async () => {
    await source?.end();
    await target?.end();
    try {
      for (const name of created) await admin.query(`DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`);
    } finally {
      await admin?.end();
    }
    // Bộ tích hợp chạy song song tạo/xóa nhiều database; dọn ba database có thể vượt mốc 10 giây mặc định.
  }, 30000);

  it('chép dữ liệu giữ nguyên số dòng, khóa và ràng buộc', async () => {
    for (const table of tables) await copyTable(source, target, table);
    await resetSequences(target);

    for (const table of tables) {
      expect({ table, rows: await countRows(target, table) }).toEqual({ table, rows: seededCounts[table] });
    }
    // Dữ liệu nguồn không bị đụng tới: đây là bản quay lại nếu Supabase lỗi.
    for (const table of tables) expect(await countRows(source, table)).toBe(seededCounts[table]);

    // Identity được đặt lại đúng: lượt mới và mức dùng mới không trùng khóa.
    const turn = randomUUID();
    const next = await target.query<{ position: string }>(
      `INSERT INTO conversation_turns (session_id, turn_id, input, status, answer)
       VALUES ($1, $2, 'Next', 'unknown', NULL) RETURNING position`, [conversationA, turn]);
    expect(Number(next.rows[0]!.position)).toBe(seededCounts.conversation_turns! + 1);
    const usage = await target.query<{ id: string }>(
      `INSERT INTO llm_usage (user_id, session_id, turn_id, reserved_tokens)
       VALUES ($1, $2, $3, 10) RETURNING id`, [userA, conversationA, turn]);
    expect(Number(usage.rows[0]!.id)).toBe(seededCounts.llm_usage! + 1);

    // Constraint của schema Prisma vẫn cưỡng chế dữ liệu cũ.
    await expect(target.query(
      `INSERT INTO conversation_turns (session_id, turn_id, input, status, answer)
       VALUES ($1, $2, 'Bad', 'replied', NULL)`, [conversationA, randomUUID()]))
      .rejects.toMatchObject({ code: '23514' });
    await expect(target.query(
      `INSERT INTO conversation_turns (session_id, turn_id, input, status, answer)
       VALUES ($1, $2, 'Orphan', 'unknown', NULL)`, [randomUUID(), randomUUID()]))
      .rejects.toMatchObject({ code: '23503' });
    await expect(target.query(
      `INSERT INTO user_accounts (user_id, username, password_hash) VALUES ($1, 'transfer_a', 'x')`, [userB]))
      .rejects.toMatchObject({ code: '23505' });
  }, 60000);

  it('DIRECT_URL được dùng cho migration thay cho DATABASE_URL', async () => {
    // DATABASE_URL cố tình không kết nối được; nếu DIRECT_URL bị bỏ qua thì lệnh sẽ thất bại.
    await migrateDatabase('postgres://nobody:nopass@127.0.0.1:1/nowhere', {
      directUrl, stdio: 'pipe',
    });
    const sql = createAdminPool(directUrl);
    try {
      const rows = await sql.query<{ n: number }>(
        "SELECT count(*)::int AS n FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'session_locks'");
      expect(rows.rows[0]!.n).toBe(1);
    } finally {
      await sql.end();
    }
  }, 60000);
});
