import Fastify, { type FastifyServerOptions } from 'fastify';
import { healthResponseSchema, type HealthResponse } from '@companion/shared';
import type { Pool } from 'pg';
import { authConfig, type AuthConfig } from './auth/config.js';
import { registerAuth } from './auth/routes.js';
import { registerConversations } from './conversations/routes.js';
import type { Llm } from './conversations/llm.js';

export function buildApp(options: FastifyServerOptions = {}, database?: Pool, config: AuthConfig = authConfig(), llm?: Llm) {
  const app = Fastify(options);

  if (database) {
    app.addHook('onClose', async () => { await database.end(); });
    registerAuth(app, database, config);
    registerConversations(app, database, llm);
  }

  app.get<{ Reply: HealthResponse }>('/health', async () => {
    return healthResponseSchema.parse({ status: 'ok' });
  });

  return app;
}
