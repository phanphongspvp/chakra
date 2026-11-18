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
    // Tùy chọn tự điều chỉnh độ khó (CHAKRA-131); mặc định bật cho phiên bản cũ.
    autoDifficulty: z.boolean().default(true),
  }).strict(),
  expiresAt: z.iso.datetime(),
}).strict();
export type SessionResponse = z.infer<typeof sessionResponseSchema>;

// Tùy chọn cấp người dùng (CHAKRA-131). `autoDifficulty` bật thì buổi luyện được tự
// điều chỉnh độ khó; mặc định bật và người học tắt được bất cứ lúc nào.
export const userPreferencesSchema = z.object({
  autoDifficulty: z.boolean(),
}).strict();
export const updateUserPreferencesSchema = userPreferencesSchema;
export type UserPreferences = z.infer<typeof userPreferencesSchema>;
