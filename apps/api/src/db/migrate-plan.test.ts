import { describe, expect, it } from 'vitest';
import {
  LEGACY_COLUMNS, LEGACY_TABLES, legacyColumnProblems, migrationUrl, planMigration,
} from './migrate-plan.js';

const legacyTables = new Set(LEGACY_TABLES);
const legacyRows = Object.entries(LEGACY_COLUMNS).flatMap(([table, columns]) =>
  columns.map((column) => ({ table_name: table, column_name: column })));

describe('quyết định migration theo trạng thái database', () => {
  it('database đã có lịch sử Prisma thì deploy bình thường', () => {
    expect(planMigration(new Set([...legacyTables, '_prisma_migrations']))).toBe('prisma');
  });

  it('database trống thì dùng baseline', () => {
    expect(planMigration(new Set())).toBe('empty');
    expect(planMigration(new Set(['pgmigrations']))).toBe('empty');
  });

  it('database cũ đủ 8 bảng và pgmigrations thì ghi nhận baseline', () => {
    expect(planMigration(new Set([...legacyTables, 'pgmigrations']))).toBe('legacy');
  });

  it('database cũ thiếu bảng, thiếu pgmigrations hoặc đã có session_locks thì dừng', () => {
    const missingTable = new Set([...legacyTables, 'pgmigrations']);
    missingTable.delete('tts_usage');
    expect(() => planMigration(missingTable)).toThrow('Schema cũ không khớp');
    expect(() => planMigration(new Set(legacyTables))).toThrow('Schema cũ không khớp');
    expect(() => planMigration(new Set([...legacyTables, 'pgmigrations', 'session_locks'])))
      .toThrow('Schema cũ không khớp');
  });
});

describe('chọn kết nối cho migration', () => {
  const pooler = 'postgres://user:pass@pooler.example:5432/chakra';

  it('DIRECT_URL trống thì dùng DATABASE_URL', () => {
    expect(migrationUrl(pooler, undefined)).toBe(pooler);
    expect(migrationUrl(pooler, '   ')).toBe(pooler);
  });

  it('DIRECT_URL hợp lệ được ưu tiên cho migration', () => {
    const direct = 'postgres://postgres:secret@db.example:5432/postgres?sslmode=require';
    expect(migrationUrl(pooler, ` ${direct} `)).toBe(direct);
  });

  it('DIRECT_URL sai định dạng bị từ chối trước khi kết nối', () => {
    expect(() => migrationUrl(pooler, 'mysql://user:pass@host/db')).toThrow('DIRECT_URL');
    expect(() => migrationUrl(pooler, 'not-a-url')).toThrow('DIRECT_URL');
  });
});

describe('đối chiếu cột của schema cũ', () => {
  it('cột khớp đầy đủ thì không có vấn đề', () => {
    expect(legacyColumnProblems([...legacyRows, { table_name: 'pgmigrations', column_name: 'id' }])).toEqual([]);
  });

  it('thiếu cột của migration cuối bị phát hiện', () => {
    const rows = legacyRows.filter((row) => !(row.table_name === 'conversations' && row.column_name === 'topic_title'));
    expect(legacyColumnProblems(rows)).toEqual(['conversations thiếu cột topic_title']);
  });

  it('thiếu nhiều cột và cột lạ đều được báo', () => {
    const rows = legacyRows
      .filter((row) => !(row.table_name === 'tts_usage' && row.column_name === 'reserved_at'))
      .concat([{ table_name: 'users', column_name: 'nickname' }]);
    expect(legacyColumnProblems(rows)).toEqual([
      'users có cột lạ nickname',
      'tts_usage thiếu cột reserved_at',
    ]);
  });

  it('bảng ngoài schema cũ không bị coi là lỗi', () => {
    expect(legacyColumnProblems(legacyRows.concat([{ table_name: 'session_locks', column_name: 'token' }])))
      .toEqual([]);
  });
});
