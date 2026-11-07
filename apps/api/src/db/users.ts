import type { Database } from './database.js';

export interface User {
  id: string;
  createdAt: Date;
  updatedAt: Date;
}

export async function createUser(database: Database): Promise<User> {
  return database.user.create({
    data: {},
    select: { id: true, createdAt: true, updatedAt: true },
  });
}

export async function findUserById(database: Database, id: string): Promise<User | null> {
  return database.user.findUnique({
    where: { id },
    select: { id: true, createdAt: true, updatedAt: true },
  });
}
