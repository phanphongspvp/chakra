import type { PrismaClient } from '@prisma/client';
import { conversationNoteSchema, type ConversationNote } from '@companion/shared';
import { ConversationError } from './errors.js';

// Chỉ chọn nội dung cần trả cho trình duyệt; không trả userId hay dữ liệu nội bộ khác.
export const noteSelect = { content: true, createdAt: true, updatedAt: true } as const;

type NoteRow = { content: string; createdAt: Date; updatedAt: Date };

export function noteView(row: NoteRow): ConversationNote {
  return conversationNoteSchema.parse({
    content: row.content,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  });
}

/**
 * Ghi chú học tập gắn với buổi và chủ sở hữu đã xác thực. Người dùng khác nhận 404
 * như buổi không tồn tại, không tiết lộ mã buổi có tồn tại hay không.
 */
export function conversationNoteService(database: PrismaClient) {
  async function assertOwned(userId: string, sessionId: string) {
    const owned = await database.conversation.findFirst({
      where: { id: sessionId, userId },
      select: { id: true },
    });
    if (!owned) throw new ConversationError(404);
  }

  // Một ghi chú cho mỗi buổi: tạo mới hoặc cập nhật bằng cùng một lệnh idempotent.
  async function save(userId: string, sessionId: string, content: string) {
    await assertOwned(userId, sessionId);
    const row = await database.conversationNote.upsert({
      where: { sessionId },
      create: { sessionId, content },
      update: { content },
      select: noteSelect,
    });
    return noteView(row);
  }

  // Xóa ghi chú không xóa buổi; gọi lại khi chưa có ghi chú vẫn an toàn.
  async function remove(userId: string, sessionId: string) {
    await assertOwned(userId, sessionId);
    await database.conversationNote.deleteMany({ where: { sessionId } });
  }

  return { save, remove };
}
