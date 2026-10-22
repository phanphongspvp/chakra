import { z } from 'zod';

export const conversationIdSchema = z.uuid();
export const createConversationSchema = z.object({}).strict();
export const sendTurnSchema = z.object({
  turnId: z.uuid(),
  input: z.string().trim().min(1).max(2000),
}).strict();
export const conversationSummarySchema = z.object({
  id: conversationIdSchema,
  createdAt: z.iso.datetime(),
}).strict();
export const turnSchema = z.discriminatedUnion('status', [
  sendTurnSchema.extend({ status: z.literal('replied'), answer: z.string().min(1).max(2000) }).strict(),
  sendTurnSchema.extend({ status: z.literal('failed'), answer: z.null() }).strict(),
  // Không rõ nhà cung cấp đã xử lý/tính phí chưa; gửi lại cùng ID không gọi lại.
  sendTurnSchema.extend({ status: z.literal('unknown'), answer: z.null() }).strict(),
]);
export const conversationSchema = conversationSummarySchema.extend({ turns: z.array(turnSchema) }).strict();
export const conversationListSchema = z.array(conversationSummarySchema);
export type Conversation = z.infer<typeof conversationSchema>;
export type ConversationSummary = z.infer<typeof conversationSummarySchema>;
export type Turn = z.infer<typeof turnSchema>;
export type SendTurn = z.infer<typeof sendTurnSchema>;
