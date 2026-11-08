import { z } from 'zod';
import { topicIdSchema } from './topics.js';

export const conversationIdSchema = z.uuid();
export const turnIdSchema = z.uuid();
// Chủ đề đã lưu chỉ cần đúng định dạng, không ép thuộc danh sách hiện tại:
// buổi cũ vẫn đọc được nếu sau này danh sách chủ đề thay đổi.
export const conversationTopicSchema = z.string().regex(/^[a-z0-9][a-z0-9-]{0,63}$/).nullable();
// Tiêu đề lưu kèm lúc tạo buổi để lịch sử vẫn hiện đúng nếu danh sách chủ đề đổi tên hoặc bỏ chủ đề.
export const conversationTopicTitleSchema = z.string().min(1).max(80).nullable();
export const createConversationSchema = z.object({ topicId: topicIdSchema }).strict();
// Body JSON rỗng của các lệnh POST không mang dữ liệu (ví dụ yêu cầu tạo giọng nói).
export const emptyJsonBodySchema = z.object({}).strict();
// Ba định dạng MediaRecorder tạo ra trên Chrome/Edge, Firefox và Safari. Backend chỉ nhận đúng các giá trị này.
export const audioMimeTypes = ['audio/webm', 'audio/ogg', 'audio/mp4'] as const;
export const audioMimeTypeSchema = z.enum(audioMimeTypes);
export const sendTurnSchema = z.object({
  turnId: turnIdSchema,
  input: z.string().trim().min(1).max(2000),
}).strict();
export const conversationSummarySchema = z.object({
  id: conversationIdSchema,
  createdAt: z.iso.datetime(),
  topic: conversationTopicSchema,
  topicTitle: conversationTopicTitleSchema,
  // Buổi cũ trước CHAKRA-37 không có trường này; đọc thành null để không phá dữ liệu đã lưu.
  endedAt: z.iso.datetime().nullable().default(null),
}).strict();
export const turnSchema = z.discriminatedUnion('status', [
  sendTurnSchema.extend({ status: z.literal('replied'), answer: z.string().min(1).max(2000) }).strict(),
  sendTurnSchema.extend({ status: z.literal('failed'), answer: z.null() }).strict(),
  // Không rõ nhà cung cấp đã xử lý/tính phí chưa; gửi lại cùng ID không gọi lại.
  sendTurnSchema.extend({ status: z.literal('unknown'), answer: z.null() }).strict(),
  // Đã chép lời nhưng chưa có câu trả lời LLM (ví dụ tiến trình dừng giữa chừng); bản chép lời nằm trong input.
  sendTurnSchema.extend({ status: z.literal('transcribed'), answer: z.null() }).strict(),
]);
// Nội dung LLM trả về: một điểm sửa, giải thích ngắn và một câu ví dụ. Không có điểm số hay CEFR.
export const feedbackContentSchema = z.object({
  priority: z.string().trim().min(1).max(200),
  explanation: z.string().trim().min(1).max(600),
  example: z.string().trim().min(1).max(300),
}).strict();
export const feedbackStatusSchema = z.enum(['pending', 'done', 'failed', 'unknown']);
export const feedbackReasonSchema = z.enum(['quota', 'provider', 'empty', 'timeout', 'invalid', 'error']);
// Trạng thái góp ý dùng chung cho endpoint kết thúc và chi tiết buổi.
// Chỉ failed vì lỗi an toàn (quota/provider) mới cho thử lại; timeout/response không dùng được là unknown.
const feedbackBaseSchema = z.discriminatedUnion('status', [
  z.object({
    status: z.literal('pending'), reason: z.null(), retryable: z.literal(false),
    priority: z.null(), explanation: z.null(), example: z.null(),
  }).strict(),
  z.object({
    status: z.literal('done'), reason: z.null(), retryable: z.literal(false),
    priority: z.string().trim().min(1).max(200),
    explanation: z.string().trim().min(1).max(600),
    example: z.string().trim().min(1).max(300),
  }).strict(),
  z.object({
    status: z.literal('failed'),
    reason: z.enum(['quota', 'provider', 'empty']),
    retryable: z.boolean(),
    priority: z.null(), explanation: z.null(), example: z.null(),
  }).strict(),
  z.object({
    status: z.literal('unknown'),
    reason: z.enum(['timeout', 'invalid', 'error']),
    retryable: z.literal(false),
    priority: z.null(), explanation: z.null(), example: z.null(),
  }).strict(),
]);
export const conversationFeedbackSchema = feedbackBaseSchema.superRefine((value, ctx) => {
  if (value.status === 'failed' && value.retryable !== (value.reason !== 'empty')) {
    ctx.addIssue({ code: 'custom', path: ['retryable'], message: 'Chỉ lỗi quota/provider mới được thử lại.' });
  }
});
export const conversationSchema = conversationSummarySchema.extend({
  turns: z.array(turnSchema),
  feedback: conversationFeedbackSchema.nullable().default(null),
}).strict();
export const conversationListSchema = z.array(conversationSummarySchema);
export const conversationEndResponseSchema = z.object({
  id: conversationIdSchema,
  endedAt: z.iso.datetime(),
  feedback: conversationFeedbackSchema,
}).strict();
export type Conversation = z.infer<typeof conversationSchema>;
export type ConversationSummary = z.infer<typeof conversationSummarySchema>;
export type ConversationFeedback = z.infer<typeof conversationFeedbackSchema>;
export type FeedbackContent = z.infer<typeof feedbackContentSchema>;
export type ConversationEndResponse = z.infer<typeof conversationEndResponseSchema>;
export type Turn = z.infer<typeof turnSchema>;
export type SendTurn = z.infer<typeof sendTurnSchema>;
