import type { PrismaClient } from '@prisma/client';
import { topicById } from '@companion/shared';
import { ConversationError } from './errors.js';
import { summarySelect, toSummary } from './summary.js';

export function conversationTopicService(database: PrismaClient) {
  // Chỉ cập nhật chủ đề và tiêu đề của buổi đang mở: không tạo lượt, không sửa bản chép lời, ghi chú
  // hay góp ý, không gọi LLM/TTS/STT. Idempotent: gọi lại cùng chủ đề trả cùng buổi.
  // Buổi đã kết thúc không đổi được, nhưng chủ đề đã lưu vẫn đọc lại được.
  async function set(userId: string, sessionId: string, topicId: string) {
    // Tiêu đề lấy từ danh sách tĩnh tại thời điểm đổi, như lúc tạo buổi.
    const topicTitle = topicById(topicId)?.title ?? null;
    const updated = await database.conversation.updateMany({
      where: { id: sessionId, userId, endedAt: null },
      data: { topic: topicId, topicTitle },
    });
    if (updated.count === 0) {
      const owned = await database.conversation.findFirst({
        where: { id: sessionId, userId }, select: { endedAt: true },
      });
      if (!owned) throw new ConversationError(404);
      throw new ConversationError(409, 'Buổi đã kết thúc. Hãy tạo buổi mới để đổi chủ đề.');
    }
    return toSummary(await database.conversation.findUniqueOrThrow({
      where: { id: sessionId }, select: summarySelect,
    }));
  }
  return { set };
}
