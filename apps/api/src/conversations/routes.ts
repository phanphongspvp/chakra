import { conversationIdSchema, createConversationSchema, sendTurnSchema } from '@companion/shared';
import type { FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import type { ConversationProvider } from './provider.js';
import { conversationService } from './service.js';

export function registerConversations(app: FastifyInstance, database: Pool, provider?: ConversationProvider) {
  const service = conversationService(database, provider);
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
  });
}
