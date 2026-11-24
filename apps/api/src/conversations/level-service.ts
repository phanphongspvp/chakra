import type { PrismaClient } from '@prisma/client';
import type { ConversationLevel } from '@companion/shared';
import { ConversationError } from './errors.js';
import { summarySelect, toSummary } from './summary.js';

export function conversationLevelService(database: PrismaClient) {
  // Chỉ cập nhật cột mức CEFR của buổi: không tạo lượt, không sửa bản chép lời,
  // không gọi LLM/TTS, không đổi hạn mức. Idempotent: gọi lại cùng giá trị trả cùng buổi.
  // Mức thuộc buổi hiện tại nên không ghi lên tài khoản hay buổi khác (CHAKRA-149).
  async function set(userId: string, sessionId: string, level: ConversationLevel) {
    return database.$transaction(async (tx) => {
      const updated = await tx.conversation.updateMany({
        where: { id: sessionId, userId, endedAt: null },
        data: { level },
      });
      if (updated.count === 0) {
        const owned = await tx.conversation.findFirst({
          where: { id: sessionId, userId }, select: { endedAt: true },
        });
        if (!owned) throw new ConversationError(404);
        throw new ConversationError(409, 'Buổi đã kết thúc. Hãy tạo buổi mới để đổi mức.');
      }
      return toSummary(await tx.conversation.findUniqueOrThrow({
        where: { id: sessionId }, select: summarySelect,
      }));
    }, { timeout: 5000, maxWait: 5000 });
  }
  return { set };
}
