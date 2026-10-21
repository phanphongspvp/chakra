import Fastify, { type FastifyServerOptions } from 'fastify';
import { healthResponseSchema, type HealthResponse } from '@companion/shared';
import type { Pool } from 'pg';
import { authConfig, type AuthConfig } from './auth/config.js';
import { registerAuth } from './auth/routes.js';
import { registerConversations } from './conversations/routes.js';
import type { ConversationProvider } from './conversations/provider.js';

export function buildApp(options: FastifyServerOptions = {}, database?: Pool, config: AuthConfig = authConfig(), provider?: ConversationProvider) {
  const app = Fastify(options);

  if (database) {
    app.addHook('onClose', async () => { await database.end(); });
    registerAuth(app, database, config);
    registerConversations(app, database, provider);
  }

  app.get<{ Reply: HealthResponse }>('/health', async () => {
    return healthResponseSchema.parse({ status: 'ok' });
  });

  return app;
}
