import { buildApp } from './app.js';
import { openDatabase } from './db/database.js';
import { authConfig } from './auth/config.js';
import { createLlm } from './conversations/llm.js';
import { emailProviderFromEnv, emailProviderKind } from './email/config.js';
import { createStt } from './stt/stt.js';
import { createTts } from './tts/tts.js';

let app: ReturnType<typeof buildApp> | undefined;

try {
  const port = Number(process.env.API_PORT ?? 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('API_PORT must be an integer between 1 and 65535.');
  }

  const config = authConfig();
  const llm = createLlm();
  const stt = createStt();
  const tts = createTts();
  const emailKind = emailProviderKind();
  const emails = emailProviderFromEnv();
  // Dọn file âm thanh còn sót sau sự cố tiến trình; sau đó quét định kỳ để không giữ file lâu trên đĩa.
  await stt.tempStore.sweep().catch((error: unknown) => { console.error('Không thể dọn file âm thanh tạm cũ.', error); });
  await tts.store.sweep().catch((error: unknown) => { console.error('Không thể dọn file giọng nói quá hạn.', error); });
  setInterval(() => {
    void stt.tempStore.sweep().catch(() => undefined);
    void tts.store.sweep().catch(() => undefined);
  }, 5 * 60 * 1000).unref();
  const database = await openDatabase(process.env.DATABASE_URL);
  const server = buildApp({
    // Chỉ đặt TRUST_PROXY là mạng của proxy tin cậy (Caddy); mặc định không tin X-Forwarded-For.
    trustProxy: process.env.TRUST_PROXY || false,
    logger: {
      redact: ['req.headers.cookie', 'req.headers.authorization', 'res.headers["set-cookie"]'],
      serializers: { req: (request) => ({ method: request.method }) },
    },
  }, database, config, { llm, stt, tts, emailProvider: emails });
  app = server;
  // Ghi rõ nhà cung cấp đang dùng (không phải bí mật) để biết `.env` đã được nạp sau khi khởi động lại.
  server.log.info({ tts: { provider: tts.config.provider, model: tts.config.model, voice: tts.config.voice } }, 'Cấu hình TTS.');
  server.log.info({ email: { provider: emailKind } }, 'Cấu hình email.');
  if (emailKind === 'fake') {
    server.log.warn('EMAIL_PROVIDER=fake: mã xác minh đăng ký không được gửi thật; đặt resend trên production.');
  }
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
