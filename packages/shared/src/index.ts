import { z } from 'zod';
export * from './conversation.js';
export * from './topics.js';
export * from './hints.js';

export const healthResponseSchema = z.object({
  status: z.literal('ok'),
});

export type HealthResponse = z.infer<typeof healthResponseSchema>;

export const usernameSchema = z.string().trim().toLowerCase().regex(/^[a-z0-9][a-z0-9._-]{2,31}$/);
export const passwordSchema = z.string().min(15).max(128);
export const userIdSchema = z.uuid();
export const loginRequestSchema = z.object({
  username: usernameSchema,
  password: passwordSchema,
}).strict();
export const sessionResponseSchema = z.object({
  user: z.object({
    id: userIdSchema,
    username: usernameSchema,
    createdAt: z.iso.datetime(),
  }).strict(),
  expiresAt: z.iso.datetime(),
}).strict();
export type SessionResponse = z.infer<typeof sessionResponseSchema>;
