import { databaseUrl } from './database.js';

// Quyết định migration cho database đích, tách khỏi phần chạy Prisma CLI để kiểm thử được.
export const BASELINE = '20261107000000_baseline';

// Tám bảng của schema cũ sau 9 migration SQL (trước khi thêm session_locks).
export const LEGACY_TABLES = [
  'auth_sessions', 'conversation_turns', 'conversations', 'llm_usage',
  'stt_usage', 'tts_usage', 'user_accounts', 'users',
];

// Cột chính xác của từng bảng legacy. Chỉ kiểm tra tên bảng là chưa đủ: database đang ở
// migration cũ vẫn đủ 8 bảng nhưng thiếu cột (ví dụ topic/topic_title), nên ghi nhận baseline
// sẽ đánh dấu nhầm là đã áp dụng và không bao giờ thêm cột còn thiếu.
export const LEGACY_COLUMNS: Readonly<Record<string, readonly string[]>> = {
  users: ['id', 'created_at', 'updated_at'],
  user_accounts: ['user_id', 'username', 'password_hash', 'active'],
  auth_sessions: ['token_hash', 'user_id', 'expires_at'],
  conversations: ['id', 'user_id', 'created_at', 'topic', 'topic_title'],
  conversation_turns: ['session_id', 'turn_id', 'position', 'input', 'status', 'answer'],
  llm_usage: ['id', 'user_id', 'session_id', 'turn_id', 'day', 'reserved_tokens', 'used_tokens'],
  stt_usage: ['session_id', 'turn_id', 'user_id', 'day', 'status', 'bytes'],
  tts_usage: [
    'session_id', 'turn_id', 'user_id', 'day', 'status', 'characters', 'file_name',
    'expires_at', 'attempts', 'reserved_at',
  ],
};

// Lỗi do wrapper tự phát hiện: thông điệp an toàn để in ra, không chứa cấu hình kết nối.
export class MigrationError extends Error {}

export type MigrationPlan = 'prisma' | 'empty' | 'legacy';

export type ColumnRow = { table_name: string; column_name: string };

export function planMigration(tables: ReadonlySet<string>): MigrationPlan {
  if (tables.has('_prisma_migrations')) return 'prisma';
  if (!tables.has('users')) return 'empty';
  const missing = LEGACY_TABLES.filter((table) => !tables.has(table));
  if (missing.length || !tables.has('pgmigrations') || tables.has('session_locks')) {
    throw new MigrationError('Schema cũ không khớp để tự động baseline. Hãy kiểm tra thủ công.');
  }
  return 'legacy';
}

// Prisma Migrate nên chạy qua kết nối trực tiếp (Supabase direct/session pooler), còn API dùng
// pooler. DIRECT_URL để trống thì dùng luôn DATABASE_URL như trước.
export function migrationUrl(poolerUrl: string, directUrl: string | undefined): string {
  const direct = directUrl?.trim();
  if (!direct) return poolerUrl;
  try {
    return databaseUrl(direct);
  } catch {
    throw new MigrationError('DIRECT_URL phải là URL PostgreSQL có tên cơ sở dữ liệu.');
  }
}

// Lấy mã lỗi Prisma (P1001, P1000, ...) để chẩn đoán mà không in nội dung có thể chứa cấu hình.
export function prismaErrorCode(error: unknown): string | undefined {
  if (typeof error !== 'object' || error === null) return undefined;
  const { errorCode, code } = error as { errorCode?: unknown; code?: unknown };
  const value = errorCode ?? code;
  return typeof value === 'string' && /^P\d{4}$/.test(value) ? value : undefined;
}

// Thông điệp đã che mọi URL và gộp một dòng; đủ để biết lỗi mạng hay xác thực mà không lộ mật khẩu.
export function migrationErrorMessage(error: unknown): string | undefined {
  if (!(error instanceof Error)) return undefined;
  const sanitized = error.message
    .replace(/postgres(ql)?:\/\/\S+/gi, '<redacted>')
    .replace(/\s+/g, ' ')
    .trim();
  if (!sanitized) return error.name;
  return `${error.name}: ${sanitized.length > 300 ? `${sanitized.slice(0, 300)}…` : sanitized}`;
}

export function legacyColumnProblems(rows: readonly ColumnRow[]): string[] {
  const actual = new Map<string, Set<string>>();
  for (const row of rows) {
    if (!(row.table_name in LEGACY_COLUMNS)) continue;
    const columns = actual.get(row.table_name) ?? new Set<string>();
    columns.add(row.column_name);
    actual.set(row.table_name, columns);
  }
  const problems: string[] = [];
  for (const [table, expected] of Object.entries(LEGACY_COLUMNS)) {
    const columns = actual.get(table) ?? new Set<string>();
    const missing = expected.filter((column) => !columns.has(column));
    const extra = [...columns].filter((column) => !expected.includes(column));
    if (missing.length) problems.push(`${table} thiếu cột ${missing.join(', ')}`);
    if (extra.length) problems.push(`${table} có cột lạ ${extra.join(', ')}`);
  }
  return problems;
}
