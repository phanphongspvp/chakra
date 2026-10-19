import { passwordSchema, usernameSchema } from '@companion/shared';
import type { Pool } from 'pg';
import { hashPassword } from './password.js';

export async function provisionAccount(database: Pool, name: string, password: string, existingUserId?: string) {
  const username = usernameSchema.parse(name);
  passwordSchema.parse(password);
  const passwordHash = await hashPassword(password);
  const client = await database.connect();
  try {
    await client.query('BEGIN');
    const id = existingUserId ?? (await client.query<{ id: string }>('INSERT INTO users DEFAULT VALUES RETURNING id')).rows[0]!.id;
    await client.query('INSERT INTO user_accounts (user_id, username, password_hash) VALUES ($1, $2, $3)',
      [id, username, passwordHash]);
    await client.query('COMMIT');
    return id;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

export async function disableAccount(database: Pool, name: string) {
  const result = await database.query('UPDATE user_accounts SET active = false WHERE username = $1 RETURNING user_id',
    [usernameSchema.parse(name)]);
  return result.rowCount === 1;
}
