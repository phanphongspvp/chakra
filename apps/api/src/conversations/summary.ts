import {
  conversationLevelSchema, conversationListItemSchema, conversationSummarySchema,
  defaultConversationDurationMinutes, defaultConversationLevel,
} from '@companion/shared';

// Cột tối thiểu của một tóm tắt buổi; dùng chung cho danh sách, chi tiết và cập nhật mức.
export type SummaryRow = {
  id: string; createdAt: Date; topic: string | null; topicTitle: string | null;
  endedAt: Date | null; durationMinutes: number | null; level: string | null;
};
export const summarySelect = {
  id: true, createdAt: true, topic: true, topicTitle: true, endedAt: true, durationMinutes: true, level: true,
} as const;

// Buổi cũ chưa có mức CEFR (CHAKRA-149) đọc thành A1 thay vì sửa dữ liệu lịch sử.
export const levelOf = (value: string | null) =>
  conversationLevelSchema.parse(value ?? defaultConversationLevel);

export const toSummary = (row: SummaryRow) => conversationSummarySchema.parse({
  id: row.id, createdAt: row.createdAt.toISOString(), topic: row.topic, topicTitle: row.topicTitle,
  endedAt: row.endedAt?.toISOString() ?? null,
  // Buổi cũ trước CHAKRA-118 lưu NULL; đọc thành 5 phút thay vì sửa dữ liệu lịch sử.
  durationMinutes: row.durationMinutes ?? defaultConversationDurationMinutes,
  level: levelOf(row.level),
});

export type ListRow = SummaryRow & { _count: { turns: number }; feedback: { status: string } | null };
export const toListItem = (row: ListRow) => conversationListItemSchema.parse({
  ...toSummary(row),
  turnCount: row._count.turns,
  feedbackStatus: row.feedback?.status ?? null,
});
