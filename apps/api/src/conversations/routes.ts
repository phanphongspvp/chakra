import {
  audioMimeTypes, conversationIdSchema, conversationListQuerySchema, createConversationSchema, emptyJsonBodySchema,
  saveConversationNoteSchema, sendTurnSchema, setConversationDifficultySchema, setConversationTopicSchema, turnIdSchema,
} from '@companion/shared';
import type { FastifyInstance } from 'fastify';
import type { Database } from '../db/database.js';
import { conversationService, type ConversationDeps } from './service.js';
import { parseAudioMimeType } from '../stt/audio.js';
import { createStt } from '../stt/stt.js';

export function registerConversations(app: FastifyInstance, database: Database, deps: ConversationDeps = {}) {
  const stt = deps.stt ?? createStt({});
  const service = conversationService(database, app.log, { ...deps, stt });
  // Chỉ ba định dạng MediaRecorder của trình duyệt; body được đọc thành Buffer, giới hạn theo byte.
  for (const mimeType of audioMimeTypes) {
    app.addContentTypeParser(mimeType, { parseAs: 'buffer', bodyLimit: stt.config.maxBytes }, (_request, body, done) => done(null, body));
  }
  // Khai báo sau hook xác thực và plugin auth trên cùng app.
  app.after(() => {
    app.get('/conversations', (request, reply) => {
      const query = conversationListQuerySchema.safeParse(request.query);
      if (!query.success) return reply.code(400).send({ message: 'Tham số lịch sử không hợp lệ.' });
      return service.list(request.authenticatedSession!.user.id, query.data);
    });
    app.get('/progress', (request) => service.progress(request.authenticatedSession!.user.id));
    app.get('/topics/today', (request) => service.topicToday(request.authenticatedSession!.user.id));
    app.post('/conversations', { bodyLimit: 256 }, async (request, reply) => {
      const body = createConversationSchema.safeParse(request.body);
      if (!body.success) return reply.code(400).send({ message: 'Yêu cầu không hợp lệ.' });
      return reply.code(201).send(await service.create(
        request.authenticatedSession!.user.id, body.data.topicId, body.data.durationMinutes));
    });
    app.get<{ Params: { sessionId: string } }>('/conversations/:sessionId', async (request, reply) => {
      const id = conversationIdSchema.safeParse(request.params.sessionId);
      if (!id.success) return reply.code(400).send({ message: 'Mã buổi không hợp lệ.' });
      return service.read(request.authenticatedSession!.user.id, id.data);
    });
    // Đổi mức độ khó của buổi đang mở; chỉ áp dụng cho lượt AI kế tiếp, không sửa lượt đã trả lời.
    app.patch<{ Params: { sessionId: string } }>('/conversations/:sessionId/difficulty', { bodyLimit: 256 }, async (request, reply) => {
      const id = conversationIdSchema.safeParse(request.params.sessionId);
      const body = setConversationDifficultySchema.safeParse(request.body);
      if (!id.success || !body.success) return reply.code(400).send({ message: 'Độ khó không hợp lệ.' });
      return service.setDifficulty(request.authenticatedSession!.user.id, id.data, body.data.difficulty);
    });
    // Đổi chủ đề của buổi đang mở; chỉ áp dụng cho lượt AI kế tiếp, không sửa lượt đã trả lời.
    app.patch<{ Params: { sessionId: string } }>('/conversations/:sessionId/topic', { bodyLimit: 256 }, async (request, reply) => {
      const id = conversationIdSchema.safeParse(request.params.sessionId);
      const body = setConversationTopicSchema.safeParse(request.body);
      if (!id.success || !body.success) return reply.code(400).send({ message: 'Chủ đề không hợp lệ.' });
      return service.setTopic(request.authenticatedSession!.user.id, id.data, body.data.topicId);
    });
    // Một ghi chú cho mỗi buổi: PUT tạo mới hoặc cập nhật, DELETE xóa nhưng giữ buổi.
    app.put<{ Params: { sessionId: string } }>('/conversations/:sessionId/note', { bodyLimit: 16384 }, async (request, reply) => {
      const id = conversationIdSchema.safeParse(request.params.sessionId);
      const body = saveConversationNoteSchema.safeParse(request.body);
      if (!id.success || !body.success) return reply.code(400).send({ message: 'Ghi chú không hợp lệ.' });
      return service.saveNote(request.authenticatedSession!.user.id, id.data, body.data.content);
    });
    app.delete<{ Params: { sessionId: string } }>('/conversations/:sessionId/note', { bodyLimit: 256 }, async (request, reply) => {
      const id = conversationIdSchema.safeParse(request.params.sessionId);
      if (!id.success || !emptyJsonBodySchema.safeParse(request.body).success) {
        return reply.code(400).send({ message: 'Ghi chú cần xóa không hợp lệ.' });
      }
      await service.deleteNote(request.authenticatedSession!.user.id, id.data);
      return reply.code(204).send();
    });
    app.post<{ Params: { sessionId: string } }>('/conversations/:sessionId/turns', { bodyLimit: 16384 }, async (request, reply) => {
      const id = conversationIdSchema.safeParse(request.params.sessionId);
      const body = sendTurnSchema.safeParse(request.body);
      if (!id.success || !body.success) return reply.code(400).send({ message: 'Lượt hội thoại không hợp lệ.' });
      return service.send(request.authenticatedSession!.user.id, id.data, body.data);
    });
    // Kết thúc buổi là idempotent: gọi lại trả góp ý đã lưu, không gọi LLM lần hai.
    app.post<{ Params: { sessionId: string } }>('/conversations/:sessionId/end', { bodyLimit: 256 }, async (request, reply) => {
      const id = conversationIdSchema.safeParse(request.params.sessionId);
      if (!id.success || !emptyJsonBodySchema.safeParse(request.body).success) {
        return reply.code(400).send({ message: 'Buổi cần kết thúc không hợp lệ.' });
      }
      return service.end(request.authenticatedSession!.user.id, id.data);
    });
    // Chỉ gọi lại khi lần trước thất bại an toàn; unknown không được tự thử lại để tránh phí hai lần.
    app.post<{ Params: { sessionId: string } }>('/conversations/:sessionId/feedback/retry', { bodyLimit: 256 }, async (request, reply) => {
      const id = conversationIdSchema.safeParse(request.params.sessionId);
      if (!id.success || !emptyJsonBodySchema.safeParse(request.body).success) {
        return reply.code(400).send({ message: 'Buổi cần thử lại góp ý không hợp lệ.' });
      }
      return service.retryFeedback(request.authenticatedSession!.user.id, id.data);
    });
    app.post<{ Params: { sessionId: string; turnId: string } }>('/conversations/:sessionId/turns/:turnId/audio', { bodyLimit: stt.config.maxBytes }, async (request, reply) => {
      const sessionId = conversationIdSchema.safeParse(request.params.sessionId);
      const turnId = turnIdSchema.safeParse(request.params.turnId);
      const mimeType = parseAudioMimeType(request.headers['content-type']);
      const rawSeconds = request.headers['x-audio-seconds'];
      const seconds = typeof rawSeconds === 'string' ? Number(rawSeconds) : Number.NaN;
      if (!sessionId.success || !turnId.success) return reply.code(400).send({ message: 'Lượt ghi âm không hợp lệ.' });
      if (!mimeType) return reply.code(415).send({ message: 'Định dạng âm thanh không được hỗ trợ. Chỉ nhận WebM, OGG hoặc MP4.' });
      // Trình duyệt khai báo thời lượng đã ghi; backend không giải mã media nên chỉ kiểm tra khai báo và giới hạn byte.
      if (!Number.isInteger(seconds) || seconds < 1 || seconds > stt.config.maxSeconds) {
        return reply.code(400).send({ message: `Thời lượng bản ghi phải từ 1 đến ${stt.config.maxSeconds} giây.` });
      }
      if (!Buffer.isBuffer(request.body) || request.body.length === 0) return reply.code(400).send({ message: 'Âm thanh rỗng. Hãy ghi âm lại.' });
      // Hủy khi trình duyệt đóng kết nối: dừng nhà cung cấp sớm và vẫn dọn file tạm trong finally của service.
      const controller = new AbortController();
      const abort = () => controller.abort();
      const close = () => { if (!reply.raw.writableFinished) controller.abort(); };
      request.raw.once('aborted', abort);
      reply.raw.once('close', close);
      try {
        return await service.transcribe(request.authenticatedSession!.user.id, sessionId.data, {
          turnId: turnId.data, audio: request.body, mimeType,
        }, controller.signal);
      } finally {
        request.raw.off('aborted', abort);
        reply.raw.off('close', close);
      }
    });
    // Chỉ dịch câu AI đã lưu của đúng người dùng; bản dịch đã có được trả lại nên bấm lại không tốn hạn mức.
    app.post<{ Params: { sessionId: string; turnId: string } }>('/conversations/:sessionId/turns/:turnId/translation', { bodyLimit: 256 }, async (request, reply) => {
      const sessionId = conversationIdSchema.safeParse(request.params.sessionId);
      const turnId = turnIdSchema.safeParse(request.params.turnId);
      if (!sessionId.success || !turnId.success || !emptyJsonBodySchema.safeParse(request.body).success) {
        return reply.code(400).send({ message: 'Lượt cần dịch không hợp lệ.' });
      }
      // Trình duyệt đóng kết nối trước lúc giữ chỗ thì không phát sinh phí; lời gọi đã bắt đầu vẫn chạy tới hạn
      // của nó để lưu bản dịch, thay vì bị ngắt và rơi vào trạng thái "chưa xác định".
      const controller = new AbortController();
      const abort = () => controller.abort();
      const close = () => { if (!reply.raw.writableFinished) controller.abort(); };
      request.raw.once('aborted', abort);
      reply.raw.once('close', close);
      try {
        return await service.translation(request.authenticatedSession!.user.id, sessionId.data, turnId.data, controller.signal);
      } finally {
        request.raw.off('aborted', abort);
        reply.raw.off('close', close);
      }
    });
    app.post<{ Params: { sessionId: string; turnId: string } }>('/conversations/:sessionId/turns/:turnId/speech', { bodyLimit: 256 }, async (request, reply) => {
      const sessionId = conversationIdSchema.safeParse(request.params.sessionId);
      const turnId = turnIdSchema.safeParse(request.params.turnId);
      // Body JSON rỗng giữ nguyên quy tắc kiểm tra Origin/Content-Type của hook xác thực.
      if (!sessionId.success || !turnId.success || !emptyJsonBodySchema.safeParse(request.body).success) {
        return reply.code(400).send({ message: 'Lượt cần đọc không hợp lệ.' });
      }
      // Trình duyệt đóng kết nối trước lúc giữ chỗ thì không giữ chỗ, không phát sinh phí. Lời gọi đã bắt đầu
      // vẫn chạy tới hạn của nó để lưu âm thanh, thay vì bị ngắt và rơi vào trạng thái "chưa xác định".
      const controller = new AbortController();
      const abort = () => controller.abort();
      const close = () => { if (!reply.raw.writableFinished) controller.abort(); };
      request.raw.once('aborted', abort);
      reply.raw.once('close', close);
      try {
        const speech = await service.speech(request.authenticatedSession!.user.id, sessionId.data, turnId.data, controller.signal);
        return reply
          .header('Content-Type', 'audio/wav')
          .header('Content-Length', speech.wav.length)
          .header('X-Speech-Cache', speech.cached ? 'hit' : 'miss')
          .send(speech.wav);
      } finally {
        request.raw.off('aborted', abort);
        reply.raw.off('close', close);
      }
    });
    // Phát âm câu ví dụ đã lưu của nhận xét (ADR-011): server tự đọc `example`, không nhận văn bản từ client.
    app.post<{ Params: { sessionId: string } }>('/conversations/:sessionId/feedback/speech', { bodyLimit: 256 }, async (request, reply) => {
      const sessionId = conversationIdSchema.safeParse(request.params.sessionId);
      if (!sessionId.success || !emptyJsonBodySchema.safeParse(request.body).success) {
        return reply.code(400).send({ message: 'Buổi cần đọc không hợp lệ.' });
      }
      const controller = new AbortController();
      const abort = () => controller.abort();
      const close = () => { if (!reply.raw.writableFinished) controller.abort(); };
      request.raw.once('aborted', abort);
      reply.raw.once('close', close);
      try {
        const speech = await service.feedbackSpeech(request.authenticatedSession!.user.id, sessionId.data, controller.signal);
        return reply
          .header('Content-Type', 'audio/wav')
          .header('Content-Length', speech.wav.length)
          .header('X-Speech-Cache', speech.cached ? 'hit' : 'miss')
          .send(speech.wav);
      } finally {
        request.raw.off('aborted', abort);
        reply.raw.off('close', close);
      }
    });
  });
}
