import { buildApp } from './app.js';
import { openDatabase } from './db/database.js';

let app: ReturnType<typeof buildApp> | undefined;

try {
  const port = Number(process.env.API_PORT ?? 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('API_PORT must be an integer between 1 and 65535.');
  }

  const database = await openDatabase(process.env.DATABASE_URL, () => {
    app?.log.error('Kết nối PostgreSQL nhàn rỗi bị lỗi.');
  });
  const server = buildApp({ logger: true }, database);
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
