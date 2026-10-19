import Fastify, { type FastifyServerOptions } from 'fastify';
import { healthResponseSchema, type HealthResponse } from '@companion/shared';
import type { Pool } from 'pg';

export function buildApp(options: FastifyServerOptions = {}, database?: Pool) {
  const app = Fastify(options);

  if (database) {
    app.addHook('onClose', async () => { await database.end(); });
  }

  app.get<{ Reply: HealthResponse }>('/health', async () => {
    return healthResponseSchema.parse({ status: 'ok' });
  });

  return app;
}
