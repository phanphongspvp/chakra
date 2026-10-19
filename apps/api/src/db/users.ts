import type { Pool } from 'pg';

export interface User {
  id: string;
  createdAt: Date;
  updatedAt: Date;
}

const columns = 'id, created_at AS "createdAt", updated_at AS "updatedAt"';

export async function createUser(database: Pool): Promise<User> {
  const result = await database.query<User>(`INSERT INTO users DEFAULT VALUES RETURNING ${columns}`);
  return result.rows[0]!;
}

export async function findUserById(database: Pool, id: string): Promise<User | null> {
  const result = await database.query<User>(`SELECT ${columns} FROM users WHERE id = $1`, [id]);
  return result.rows[0] ?? null;
}
