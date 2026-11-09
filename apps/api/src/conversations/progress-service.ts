import { Prisma, type PrismaClient } from '@prisma/client';
import { practiceProgressSchema, type PracticeProgress } from '@companion/shared';

type DayCount = { count: number };

/**
 * Khung tiến bộ tối giản, chỉ đếm dữ liệu đã lưu. Không suy ra trình độ CEFR,
 * không chấm điểm và không dùng số liệu mẫu.
 */
export function conversationProgressService(database: PrismaClient) {
  async function get(userId: string): Promise<PracticeProgress> {
    const [endedSessions, totalTurns, last, days] = await Promise.all([
      database.conversation.count({ where: { userId, endedAt: { not: null } } }),
      database.conversationTurn.count({ where: { conversation: { userId } } }),
      // Buổi chưa có lượt chưa phải một lần luyện tập.
      database.conversation.findFirst({
        where: { userId, turns: { some: {} } },
        orderBy: { createdAt: 'desc' },
        select: { createdAt: true },
      }),
      // Ngày luyện tính theo ngày UTC của buổi có ít nhất một lượt; PostgreSQL
      // gộp ngày chính xác hơn việc tải toàn bộ lịch sử về Node.
      database.$queryRaw<DayCount[]>(Prisma.sql`
        SELECT count(DISTINCT (c.created_at AT TIME ZONE 'UTC')::date)::int AS count
        FROM conversations c
        WHERE c.user_id = ${userId}::uuid
          AND EXISTS (SELECT 1 FROM conversation_turns t WHERE t.session_id = c.id)
      `),
    ]);

    return practiceProgressSchema.parse({
      endedSessions,
      totalTurns,
      practiceDays: days[0]?.count ?? 0,
      lastPracticedAt: last?.createdAt.toISOString() ?? null,
    });
  }

  return { get };
}
