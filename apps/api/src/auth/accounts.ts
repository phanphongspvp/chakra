import { passwordSchema, usernameSchema } from '@companion/shared';
import type { Database } from '../db/database.js';
import { hashPassword } from './password.js';

export async function provisionAccount(database: Database, name: string, password: string, existingUserId?: string) {
  const username = usernameSchema.parse(name);
  passwordSchema.parse(password);
  const passwordHash = await hashPassword(password);
  return database.$transaction(async (tx) => {
    const id = existingUserId ?? (await tx.user.create({ data: {}, select: { id: true } })).id;
    await tx.userAccount.create({ data: { userId: id, username, passwordHash } });
    return id;
  }, { timeout: 5000, maxWait: 5000 });
}

export async function disableAccount(database: Database, name: string) {
  const result = await database.userAccount.updateMany({
    where: { username: usernameSchema.parse(name) },
    data: { active: false },
  });
  return result.count === 1;
}
