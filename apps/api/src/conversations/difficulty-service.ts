import type { PrismaClient } from '@prisma/client';
import type { ConversationDifficulty } from '@companion/shared';
import { autoDifficultyHoldTurns } from './auto-difficulty.js';
import { ConversationError } from './errors.js';
import { summarySelect, toSummary } from './summary.js';

export function conversationDifficultyService(database: PrismaClient) {
  // Chỉ cập nhật cột độ khó và mốc tạm dừng tự điều chỉnh: không tạo lượt, không sửa bản chép lời,
  // không gọi LLM/TTS, không đổi hạn mức. Idempotent: gọi lại cùng giá trị trả cùng buổi.
  // Buổi đã kết thúc không đổi được, nhưng mức đã chọn vẫn đọc lại được.
  async function set(userId: string, sessionId: string, difficulty: ConversationDifficulty) {
    return database.$transaction(async (tx) => {
      const turnCount = await tx.conversationTurn.count({ where: { sessionId } });
      const updated = await tx.conversation.updateMany({
        where: { id: sessionId, userId, endedAt: null },
        data: { difficulty, autoDifficultyHoldUntil: turnCount + autoDifficultyHoldTurns },
      });
      if (updated.count === 0) {
        const owned = await tx.conversation.findFirst({
          where: { id: sessionId, userId }, select: { endedAt: true },
        });
        if (!owned) throw new ConversationError(404);
        throw new ConversationError(409, 'Buổi đã kết thúc. Hãy tạo buổi mới để đổi độ khó.');
      }
      return toSummary(await tx.conversation.findUniqueOrThrow({
        where: { id: sessionId }, select: summarySelect,
      }));
    }, { timeout: 5000, maxWait: 5000 });
  }
  return { set };
}
