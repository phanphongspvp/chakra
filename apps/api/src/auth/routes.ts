import cookie from '@fastify/cookie';
import rateLimit from '@fastify/rate-limit';
import { loginRequestSchema, sessionResponseSchema, type SessionResponse } from '@companion/shared';
import type { FastifyInstance, FastifyError } from 'fastify';
import type { Database } from '../db/database.js';
import type { AuthConfig } from './config.js';
import { authService, sessionSeconds } from './service.js';

declare module 'fastify' {
  interface FastifyRequest { authenticatedSession: SessionResponse | null }
}

export function registerAuth(app: FastifyInstance, database: Database, config: AuthConfig) {
  const service = authService(database);
  const cookieOptions = { path: '/', httpOnly: true, secure: config.secure, sameSite: 'strict' as const };
  app.register(cookie);
  app.register(rateLimit, { global: false });
  app.decorateRequest('authenticatedSession', null);

  app.addHook('onRequest', async (_request, reply) => { reply.header('Cache-Control', 'no-store'); });
  app.addHook('preValidation', async (request, reply) => {
    // Lượt ghi âm gửi body nhị phân, không phải JSON; route tự kiểm tra MIME và chữ ký file.
    const audioUpload = request.routeOptions.url === '/conversations/:sessionId/turns/:turnId/audio';
    // Link hủy trong email dùng token, không cần phiên và email client one-click không gửi Origin/JSON.
    const unsubscribe = request.routeOptions.url === '/reminders/unsubscribe';
    const jsonBody = request.headers['content-type']?.split(';')[0]?.trim() === 'application/json';
    if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method) && !unsubscribe &&
        (request.headers.origin !== config.origin || (!audioUpload && !jsonBody))) {
      return reply.code(403).send({ message: 'Yêu cầu không được phép.' });
    }
    const publicRoute = (request.method === 'GET' && request.routeOptions.url === '/health') ||
      (request.method === 'POST' && request.routeOptions.url === '/auth/login') ||
      unsubscribe;
    if (publicRoute) return;
    request.authenticatedSession = await service.session(request.cookies[config.cookieName]);
    if (!request.authenticatedSession) {
      reply.clearCookie(config.cookieName, cookieOptions);
      return reply.code(401).send({ message: 'Vui lòng đăng nhập.' });
    }
  });

  // Plugin rate-limit cần cài hook onRoute trước khi khai báo các route.
  app.after(() => {
    app.post('/auth/login', { config: { rateLimit: { max: 5, timeWindow: '1 minute' } }, bodyLimit: 4096 }, async (request, reply) => {
      const parsed = loginRequestSchema.safeParse(request.body);
      if (!parsed.success) return reply.code(400).send({ message: 'Thông tin đăng nhập không hợp lệ.' });
      const result = await service.login(parsed.data.username, parsed.data.password, request.cookies[config.cookieName]);
      if (!result) return reply.code(401).send({ message: 'Tên tài khoản hoặc mật khẩu không đúng.' });
      reply.setCookie(config.cookieName, result.token, { ...cookieOptions, maxAge: sessionSeconds });
      return sessionResponseSchema.parse(result.profile);
    });
    app.get('/auth/me', async (request) => sessionResponseSchema.parse(request.authenticatedSession));
    app.post('/auth/logout', async (request, reply) => {
      await service.logout(request.cookies[config.cookieName]);
      reply.clearCookie(config.cookieName, cookieOptions);
      return reply.code(204).send();
    });
  });

  app.setErrorHandler<FastifyError>((error, _request, reply) => {
    const status = error.statusCode && error.statusCode >= 400 && error.statusCode <= 599 ? error.statusCode : 500;
    if (status === 500) app.log.error('Không thể xử lý yêu cầu API.');
    const message = status === 429 ? 'Bạn đã thử quá nhiều lần. Vui lòng chờ một phút.'
      : status === 413 ? 'Dữ liệu gửi lên quá lớn.'
      : status === 415 ? 'Định dạng gửi lên không được hỗ trợ.'
      : 'Không thể xử lý yêu cầu.';
    reply.code(status).send({ message });
  });
  app.setNotFoundHandler((_request, reply) => {
    reply.code(404).send({ message: 'Không tìm thấy API.' });
  });
}
