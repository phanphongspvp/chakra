import cors from '@fastify/cors';
import Fastify, { type FastifyServerOptions } from 'fastify';
import { healthResponseSchema, type HealthResponse } from '@companion/shared';
import type { Database } from './db/database.js';
import { authConfig, type AuthConfig } from './auth/config.js';
import { registerAuth } from './auth/routes.js';
import { registerConversations } from './conversations/routes.js';
import type { ConversationDeps } from './conversations/service.js';
import type { EmailProvider } from './email/provider.js';
import { registerPreferences } from './preferences/routes.js';
import { registerReminders } from './reminders/routes.js';

export type AppDeps = ConversationDeps & {
  emailProvider?: EmailProvider;
  now?: () => Date;
};

// Phụ thuộc nhà cung cấp nằm trong một đối tượng để thêm lớp mới (ví dụ TTS) không phải sửa mọi nơi gọi.
export function buildApp(options: FastifyServerOptions = {}, database?: Database, config: AuthConfig = authConfig(), deps: AppDeps = {}) {
  const app = Fastify(options);

  if (database) {
    app.addHook('onClose', async () => { await database.$disconnect(); });
    // Web có thể ở origin khác (Cloudflare Pages): cho phép đúng APP_ORIGIN, gửi cookie phiên
    // và hai header riêng của luồng ghi âm. Preflight được xử lý trước hook xác thực.
    app.register(cors, {
      origin: config.origin,
      credentials: true,
      methods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'X-Audio-Seconds'],
      maxAge: 600,
    });
    registerAuth(app, database, config, {
      ...(deps.emailProvider ? { emailProvider: deps.emailProvider } : {}),
      ...(deps.now ? { now: deps.now } : {}),
    });
    registerPreferences(app, database);
    registerReminders(app, database);
    registerConversations(app, database, deps);
  }

  app.get<{ Reply: HealthResponse }>('/health', async () => {
    return healthResponseSchema.parse({ status: 'ok' });
  });

  return app;
}
