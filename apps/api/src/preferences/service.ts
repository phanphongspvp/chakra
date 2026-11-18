import { userPreferencesSchema } from '@companion/shared';
import type { Database } from '../db/database.js';

// Tùy chọn cấp người dùng, xác định bằng userId lấy từ phiên đăng nhập.
export function preferencesService(database: Database) {
  const select = { autoDifficulty: true } as const;

  async function read(userId: string) {
    return userPreferencesSchema.parse(await database.user.findUniqueOrThrow({ where: { id: userId }, select }));
  }

  async function update(userId: string, autoDifficulty: boolean) {
    return userPreferencesSchema.parse(await database.user.update({
      where: { id: userId }, data: { autoDifficulty }, select,
    }));
  }

  return { read, update };
}
