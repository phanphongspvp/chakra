import { updateUserPreferencesSchema } from '@companion/shared';
import type { FastifyInstance } from 'fastify';
import type { Database } from '../db/database.js';
import { preferencesService } from './service.js';

export function registerPreferences(app: FastifyInstance, database: Database) {
  const service = preferencesService(database);
  // Khai báo sau hook xác thực và plugin auth trên cùng app.
  app.after(() => {
    app.get('/preferences', (request) => service.read(request.authenticatedSession!.user.id));
    app.patch('/preferences', { bodyLimit: 256 }, async (request, reply) => {
      const body = updateUserPreferencesSchema.safeParse(request.body);
      if (!body.success) return reply.code(400).send({ message: 'Tùy chọn không hợp lệ.' });
      return service.update(request.authenticatedSession!.user.id, body.data.autoDifficulty);
    });
  });
}
