import {
  conversationDifficultySchema, conversationListItemSchema, conversationSummarySchema,
  defaultConversationDifficulty, defaultConversationDurationMinutes,
} from '@companion/shared';

// Cột tối thiểu của một tóm tắt buổi; dùng chung cho danh sách, chi tiết và cập nhật độ khó.
export type SummaryRow = {
  id: string; createdAt: Date; topic: string | null; topicTitle: string | null;
  endedAt: Date | null; durationMinutes: number | null; difficulty: string | null;
};
export const summarySelect = {
  id: true, createdAt: true, topic: true, topicTitle: true, endedAt: true, durationMinutes: true, difficulty: true,
} as const;

// Buổi cũ trước CHAKRA-120 lưu NULL; đọc thành "standard" thay vì sửa dữ liệu lịch sử.
export const difficultyOf = (value: string | null) =>
  conversationDifficultySchema.parse(value ?? defaultConversationDifficulty);

export const toSummary = (row: SummaryRow) => conversationSummarySchema.parse({
  id: row.id, createdAt: row.createdAt.toISOString(), topic: row.topic, topicTitle: row.topicTitle,
  endedAt: row.endedAt?.toISOString() ?? null,
  // Buổi cũ trước CHAKRA-118 lưu NULL; đọc thành 5 phút thay vì sửa dữ liệu lịch sử.
  durationMinutes: row.durationMinutes ?? defaultConversationDurationMinutes,
  difficulty: difficultyOf(row.difficulty),
});

export type ListRow = SummaryRow & { _count: { turns: number }; feedback: { status: string } | null };
export const toListItem = (row: ListRow) => conversationListItemSchema.parse({
  ...toSummary(row),
  turnCount: row._count.turns,
  feedbackStatus: row.feedback?.status ?? null,
});
