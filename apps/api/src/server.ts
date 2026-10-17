import { buildApp } from './app.js';

const app = buildApp({ logger: true });

try {
  const port = Number(process.env.API_PORT ?? 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('API_PORT must be an integer between 1 and 65535.');
  }

  await app.listen({ port, host: process.env.API_HOST ?? '127.0.0.1' });

  for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    process.once(signal, () => {
      void app.close().catch((error: unknown) => {
        app.log.error(error);
        process.exitCode = 1;
      });
    });
  }
} catch (error) {
  app.log.error(error);
  process.exitCode = 1;
}
