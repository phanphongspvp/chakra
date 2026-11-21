import { z } from 'zod';
import { topicIdSchema } from './topics.js';

export const conversationIdSchema = z.uuid();
export const turnIdSchema = z.uuid();
// Chủ đề đã lưu chỉ cần đúng định dạng, không ép thuộc danh sách hiện tại:
// buổi cũ vẫn đọc được nếu sau này danh sách chủ đề thay đổi.
export const conversationTopicSchema = z.string().regex(/^[a-z0-9][a-z0-9-]{0,63}$/).nullable();
// Tiêu đề lưu kèm lúc tạo buổi để lịch sử vẫn hiện đúng nếu danh sách chủ đề đổi tên hoặc bỏ chủ đề.
export const conversationTopicTitleSchema = z.string().min(1).max(80).nullable();
// Ba lựa chọn thời lượng của bộ chọn thường; buổi cũ không có giá trị được coi là 5 phút.
export const conversationDurations = [5, 10, 15] as const;
export const defaultConversationDurationMinutes = 5;
// Buổi quay lại nhẹ sau thời gian nghỉ dùng 2 phút (blueprint 3.1, CHAKRA-121);
// không đưa vào bộ chọn thường để người học không vô tình chọn buổi quá ngắn.
export const comebackConversationDurationMinutes = 2;
export const conversationDurationSchema = z.union([z.literal(2), z.literal(5), z.literal(10), z.literal(15)]);
export const createConversationSchema = z.object({
  topicId: topicIdSchema,
  durationMinutes: conversationDurationSchema.default(defaultConversationDurationMinutes),
}).strict();
// Ba mức độ khó của buổi luyện (blueprint 3.3). Buổi cũ trước CHAKRA-120 không có giá trị
// được coi là "standard"; không suy ra CEFR và không chấm điểm.
export const conversationDifficulties = ['easier', 'standard', 'harder'] as const;
export const defaultConversationDifficulty = 'standard';
export const conversationDifficultySchema = z.enum(conversationDifficulties);
export const setConversationDifficultySchema = z.object({ difficulty: conversationDifficultySchema }).strict();
// Đổi chủ đề của buổi đang mở (CHAKRA-133): chỉ nhận mã trong danh sách tĩnh hiện tại.
export const setConversationTopicSchema = z.object({ topicId: topicIdSchema }).strict();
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
  // Buổi cũ trước CHAKRA-118 không có thời lượng; coi là 5 phút thay vì sửa dữ liệu lịch sử.
  durationMinutes: conversationDurationSchema.default(defaultConversationDurationMinutes),
  // Buổi cũ trước CHAKRA-120 không có độ khó; coi là "standard" thay vì sửa dữ liệu lịch sử.
  difficulty: conversationDifficultySchema.default(defaultConversationDifficulty),
}).strict();
// Ghi chú học tập do người dùng tự nhập. Mỗi buổi có tối đa một ghi chú;
// nội dung được cắt khoảng trắng hai đầu trước khi lưu.
export const conversationNoteContentSchema = z.string().trim().min(1).max(2000);
export const conversationNoteSchema = z.object({
  content: z.string().min(1).max(2000),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
}).strict();
export const saveConversationNoteSchema = z.object({ content: conversationNoteContentSchema }).strict();
// Danh sách lịch sử có phân trang và thêm số liệu tóm tắt để không tải toàn bộ buổi.
export const conversationFeedbackStatusSchema = z.enum(['pending', 'done', 'failed', 'unknown']);
export const conversationListItemSchema = conversationSummarySchema.extend({
  turnCount: z.number().int().nonnegative().default(0),
  // null khi buổi chưa có góp ý; buổi cũ trước CHAKRA-37 cũng đọc được.
  feedbackStatus: conversationFeedbackStatusSchema.nullable().default(null),
}).strict();
export const conversationPageSchema = z.object({
  items: z.array(conversationListItemSchema),
  // Con trỏ là mã buổi cuối trang; null khi đã hết dữ liệu.
  nextCursor: conversationIdSchema.nullable(),
  total: z.number().int().nonnegative(),
}).strict();
export const conversationListQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(20),
  cursor: conversationIdSchema.optional(),
}).strict();
// Khung tiến bộ tối giản, tính từ dữ liệu đã lưu. Không suy ra CEFR hay chấm điểm.
export const practiceProgressSchema = z.object({
  endedSessions: z.number().int().nonnegative(),
  totalTurns: z.number().int().nonnegative(),
  practiceDays: z.number().int().nonnegative(),
  lastPracticedAt: z.iso.datetime().nullable(),
}).strict();
// Bản dịch tiếng Việt của câu AI (CHAKRA-119) do người học yêu cầu; lượt chưa dịch đọc thành null.
// Dài hơn câu tiếng Anh (tối đa 2000) vì tiếng Việt thường chiếm nhiều ký tự hơn.
export const turnTranslationSchema = z.string().trim().min(1).max(3000).nullable().default(null);
const turnResponseSchema = sendTurnSchema.extend({ translation: turnTranslationSchema }).strict();
export const turnSchema = z.discriminatedUnion('status', [
  turnResponseSchema.extend({ status: z.literal('replied'), answer: z.string().min(1).max(2000) }).strict(),
  turnResponseSchema.extend({ status: z.literal('failed'), answer: z.null() }).strict(),
  // Không rõ nhà cung cấp đã xử lý/tính phí chưa; gửi lại cùng ID không gọi lại.
  turnResponseSchema.extend({ status: z.literal('unknown'), answer: z.null() }).strict(),
  // Đã chép lời nhưng chưa có câu trả lời LLM (ví dụ tiến trình dừng giữa chừng); bản chép lời nằm trong input.
  turnResponseSchema.extend({ status: z.literal('transcribed'), answer: z.null() }).strict(),
]);
// Phản hồi gửi lượt (văn bản hoặc sau khi chép lời) kèm mức độ khó đã dùng cho câu trả lời này
// và mức cũ nếu hệ thống vừa tự đổi (CHAKRA-131). Lượt lưu trong lịch sử không có hai trường này.
// Hai trường tùy chọn để web và API lệch phiên bản trong lúc deploy vẫn đọc được phản hồi cũ;
// khi thiếu, giao diện giữ nguyên mức đang hiển thị và không hiện thông báo tự đổi.
const sendTurnResponseSchemaBase = turnResponseSchema.extend({
  difficulty: conversationDifficultySchema.optional(),
  autoAdjustedFrom: conversationDifficultySchema.nullable().optional(),
});
export const sendTurnResponseSchema = z.discriminatedUnion('status', [
  sendTurnResponseSchemaBase.extend({ status: z.literal('replied'), answer: z.string().min(1).max(2000) }).strict(),
  sendTurnResponseSchemaBase.extend({ status: z.literal('failed'), answer: z.null() }).strict(),
  sendTurnResponseSchemaBase.extend({ status: z.literal('unknown'), answer: z.null() }).strict(),
]);
// Phản hồi tạo bản dịch: chỉ trả bản dịch đã lưu của đúng lượt, không trả câu gốc.
// Chỉ lỗi bị từ chối rõ ràng mới thử lại được; timeout/phản hồi không dùng được là "chưa xác định".
export const translationResponseSchema = z.discriminatedUnion('status', [
  z.object({
    turnId: turnIdSchema, status: z.literal('done'),
    translation: z.string().trim().min(1).max(3000), retryable: z.literal(false),
  }).strict(),
  z.object({
    turnId: turnIdSchema, status: z.literal('failed'),
    reason: z.literal('provider'), translation: z.null(), retryable: z.literal(true),
  }).strict(),
  z.object({
    turnId: turnIdSchema, status: z.literal('unknown'),
    reason: z.enum(['timeout', 'invalid', 'error']), translation: z.null(), retryable: z.literal(false),
  }).strict(),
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
  // Buổi cũ hoặc buổi chưa có ghi chú đọc thành null.
  note: conversationNoteSchema.nullable().default(null),
}).strict();
export const conversationEndResponseSchema = z.object({
  id: conversationIdSchema,
  endedAt: z.iso.datetime(),
  feedback: conversationFeedbackSchema,
}).strict();
export type Conversation = z.infer<typeof conversationSchema>;
export type ConversationDurationMinutes = z.infer<typeof conversationDurationSchema>;
export type ConversationDifficulty = z.infer<typeof conversationDifficultySchema>;
export type ConversationSummary = z.infer<typeof conversationSummarySchema>;
export type ConversationListItem = z.infer<typeof conversationListItemSchema>;
export type ConversationPage = z.infer<typeof conversationPageSchema>;
export type ConversationNote = z.infer<typeof conversationNoteSchema>;
export type PracticeProgress = z.infer<typeof practiceProgressSchema>;
export type ConversationFeedback = z.infer<typeof conversationFeedbackSchema>;
export type FeedbackContent = z.infer<typeof feedbackContentSchema>;
export type TranslationResponse = z.infer<typeof translationResponseSchema>;
export type ConversationEndResponse = z.infer<typeof conversationEndResponseSchema>;
export type Turn = z.infer<typeof turnSchema>;
export type SendTurnResponse = z.infer<typeof sendTurnResponseSchema>;
export type SendTurn = z.infer<typeof sendTurnSchema>;
