import Fastify, { type FastifyServerOptions } from 'fastify';
import { healthResponseSchema, type HealthResponse } from '@companion/shared';
import type { Database } from './db/database.js';
import { authConfig, type AuthConfig } from './auth/config.js';
import { registerAuth } from './auth/routes.js';
import { registerConversations } from './conversations/routes.js';
import type { ConversationDeps } from './conversations/service.js';

// Phụ thuộc nhà cung cấp nằm trong một đối tượng để thêm lớp mới (ví dụ TTS) không phải sửa mọi nơi gọi.
export function buildApp(options: FastifyServerOptions = {}, database?: Database, config: AuthConfig = authConfig(), deps: ConversationDeps = {}) {
  const app = Fastify(options);

  if (database) {
    app.addHook('onClose', async () => { await database.$disconnect(); });
    registerAuth(app, database, config);
    registerConversations(app, database, deps);
  }

  app.get<{ Reply: HealthResponse }>('/health', async () => {
    return healthResponseSchema.parse({ status: 'ok' });
  });

  return app;
}
