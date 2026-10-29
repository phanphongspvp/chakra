import { audioMimeTypes, conversationIdSchema, createConversationSchema, sendTurnSchema, turnIdSchema } from '@companion/shared';
import type { FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import type { Llm } from './llm.js';
import { conversationService } from './service.js';
import { parseAudioMimeType } from '../stt/audio.js';
import { createStt, type Stt } from '../stt/stt.js';
import { createTts, type Tts } from '../tts/tts.js';

export function registerConversations(app: FastifyInstance, database: Pool, llm?: Llm, stt: Stt = createStt({}), tts?: Tts) {
  const service = conversationService(database, app.log, llm, stt, tts ?? createTts({}));
  // Chỉ ba định dạng MediaRecorder của trình duyệt; body được đọc thành Buffer, giới hạn theo byte.
  for (const mimeType of audioMimeTypes) {
    app.addContentTypeParser(mimeType, { parseAs: 'buffer', bodyLimit: stt.config.maxBytes }, (_request, body, done) => done(null, body));
  }
  // Khai báo sau hook xác thực và plugin auth trên cùng app.
  app.after(() => {
    app.get('/conversations', (request) => service.list(request.authenticatedSession!.user.id));
    app.post('/conversations', { bodyLimit: 256 }, async (request, reply) => {
      if (!createConversationSchema.safeParse(request.body).success) return reply.code(400).send({ message: 'Yêu cầu không hợp lệ.' });
      return reply.code(201).send(await service.create(request.authenticatedSession!.user.id));
    });
    app.get<{ Params: { sessionId: string } }>('/conversations/:sessionId', async (request, reply) => {
      const id = conversationIdSchema.safeParse(request.params.sessionId);
      if (!id.success) return reply.code(400).send({ message: 'Mã buổi không hợp lệ.' });
      return service.read(request.authenticatedSession!.user.id, id.data);
    });
    app.post<{ Params: { sessionId: string } }>('/conversations/:sessionId/turns', { bodyLimit: 16384 }, async (request, reply) => {
      const id = conversationIdSchema.safeParse(request.params.sessionId);
      const body = sendTurnSchema.safeParse(request.body);
      if (!id.success || !body.success) return reply.code(400).send({ message: 'Lượt hội thoại không hợp lệ.' });
      return service.send(request.authenticatedSession!.user.id, id.data, body.data);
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
    app.post<{ Params: { sessionId: string; turnId: string } }>('/conversations/:sessionId/turns/:turnId/speech', { bodyLimit: 256 }, async (request, reply) => {
      const sessionId = conversationIdSchema.safeParse(request.params.sessionId);
      const turnId = turnIdSchema.safeParse(request.params.turnId);
      // Body JSON rỗng giữ nguyên quy tắc kiểm tra Origin/Content-Type của hook xác thực.
      if (!sessionId.success || !turnId.success || !createConversationSchema.safeParse(request.body).success) {
        return reply.code(400).send({ message: 'Lượt cần đọc không hợp lệ.' });
      }
      // Hủy khi trình duyệt đóng kết nối: dừng nhà cung cấp sớm, kết quả chưa xác định thì không gọi lại.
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
  });
}
