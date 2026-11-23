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

// Đăng ký công khai (CHAKRA-148): chỉ nhận email @gmail.com, chuẩn hoá chữ thường.
// Email là tên tài khoản của người tự đăng ký; tài khoản CLI cũ vẫn dùng tên ngắn.
export const emailAddressSchema = z.string().trim().toLowerCase().pipe(z.email().max(254));
export const gmailAddressSchema = emailAddressSchema.refine((value) => value.endsWith('@gmail.com'), {
  message: 'Chỉ hỗ trợ email @gmail.com.',
});
export const accountNameSchema = z.union([usernameSchema, emailAddressSchema]);
export const verificationCodeSchema = z.string().regex(/^\d{6}$/);
export const verificationTokenSchema = z.string().regex(/^[a-f0-9]{64}$/);
// Bước 1 chỉ nhận email; mật khẩu và đồng ý quyền riêng tư chỉ đến sau khi xác minh OTP.
export const registerRequestSchema = z.object({
  email: gmailAddressSchema,
}).strict();
export const verifyEmailRequestSchema = z.object({
  email: gmailAddressSchema,
  code: verificationCodeSchema,
}).strict();
export const verificationResponseSchema = z.object({
  verificationToken: verificationTokenSchema,
}).strict();
export const completeRegistrationSchema = z.object({
  email: gmailAddressSchema,
  verificationToken: verificationTokenSchema,
  password: passwordSchema,
  // Bắt buộc đồng ý điều khoản/quyền riêng tư trước khi tạo tài khoản.
  consent: z.literal(true),
}).strict();
export const resendVerificationSchema = z.object({
  email: gmailAddressSchema,
}).strict();

export const loginRequestSchema = z.object({
  identifier: z.string().trim().toLowerCase().min(1).max(254),
  password: passwordSchema,
}).strict();
export const sessionResponseSchema = z.object({
  user: z.object({
    id: userIdSchema,
    username: accountNameSchema,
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

// Nhắc học qua email (CHAKRA-134). Email do chủ hệ thống cấp; người dùng chỉ bật/tắt
// và chọn giờ nhận trong khung 08:00–20:00, ngoài giờ yên tĩnh 21:00–08:00.
export const reminderEmailSchema = z.email().max(254).transform((value) => value.trim().toLowerCase());
export const reminderHourSchema = z.number().int().min(8).max(20);
export const reminderTimezoneSchema = z.string().trim().min(1).max(64).refine((value) => {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}, { message: 'Múi giờ không hợp lệ.' });

export const reminderSettingsSchema = z.object({
  enabled: z.boolean(),
  hour: reminderHourSchema,
  timezone: z.string().max(64).nullable(),
  email: reminderEmailSchema.nullable(),
}).strict();
export const updateReminderSettingsSchema = z.object({
  enabled: z.boolean(),
  hour: reminderHourSchema.optional(),
  timezone: reminderTimezoneSchema.optional(),
}).strict();
export type ReminderSettings = z.infer<typeof reminderSettingsSchema>;
