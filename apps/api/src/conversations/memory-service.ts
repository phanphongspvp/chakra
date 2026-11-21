import type { Prisma } from '@prisma/client';
import { MEMORY_LIMITS, type LearnerMemory } from './context.js';
import { practiceSummary } from './progress-service.js';

/**
 * Nạp bộ nhớ gửi LLM cho một lượt (CHAKRA-132): hồ sơ đếm từ dữ liệu đã lưu và ghi chú học tập
 * của chính người dùng. Mọi truy vấn lọc theo `userId` đã xác thực nên không đọc ghi chú của người khác.
 */
export async function loadLearnerMemory(
  database: Pick<Prisma.TransactionClient, 'conversationNote' | 'conversation' | '$queryRaw'>,
  userId: string, topic: string | null,
): Promise<LearnerMemory> {
  const [summary, notes] = await Promise.all([
    practiceSummary(database, userId),
    database.conversationNote.findMany({
      // Buổi có chủ đề: chỉ ghi chú của buổi cùng chủ đề, bỏ ghi chú lạc đề.
      // Buổi không có chủ đề (dữ liệu cũ): lấy ghi chú mới nhất của người dùng.
      where: { conversation: { userId, ...(topic ? { topic } : {}) } },
      orderBy: { updatedAt: 'desc' },
      take: MEMORY_LIMITS.notes,
      select: { content: true },
    }),
  ]);
  return { ...summary, notes: notes.map((note) => note.content) };
}
