import { buildApp } from './app.js';
import { openDatabase } from './db/database.js';
import { authConfig } from './auth/config.js';
import { createLlm } from './conversations/llm.js';

let app: ReturnType<typeof buildApp> | undefined;

try {
  const port = Number(process.env.API_PORT ?? 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('API_PORT must be an integer between 1 and 65535.');
  }

  const config = authConfig();
  const llm = createLlm();
  const database = await openDatabase(process.env.DATABASE_URL, () => {
    app?.log.error('Kết nối PostgreSQL nhàn rỗi bị lỗi.');
  });
  const server = buildApp({
    // Chỉ đặt TRUST_PROXY là mạng của proxy tin cậy (Caddy); mặc định không tin X-Forwarded-For.
    trustProxy: process.env.TRUST_PROXY || false,
    logger: {
      redact: ['req.headers.cookie', 'req.headers.authorization', 'res.headers["set-cookie"]'],
      serializers: { req: (request) => ({ method: request.method }) },
    },
  }, database, config, llm);
  app = server;
  await server.listen({ port, host: process.env.API_HOST ?? '127.0.0.1' });

  for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    process.once(signal, () => {
      void server.close().catch((error: unknown) => {
        server.log.error(error);
        process.exitCode = 1;
      });
    });
  }
} catch (error) {
  if (app) {
    app.log.error(error);
    await app.close();
  } else {
    console.error((error as Error).message);
  }
  process.exitCode = 1;
}
