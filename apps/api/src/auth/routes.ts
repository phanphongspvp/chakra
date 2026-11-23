import cookie from '@fastify/cookie';
import rateLimit from '@fastify/rate-limit';
import {
  completeRegistrationSchema, loginRequestSchema, registerRequestSchema, resendVerificationSchema,
  sessionResponseSchema, verificationResponseSchema, verifyEmailRequestSchema, type SessionResponse,
} from '@companion/shared';
import type { FastifyInstance, FastifyError } from 'fastify';
import type { Database } from '../db/database.js';
import type { EmailProvider } from '../email/provider.js';
import { emailProviderFromEnv } from '../email/config.js';
import type { AuthConfig } from './config.js';
import { registrationService } from './registration.js';
import { authService, sessionSeconds } from './service.js';

declare module 'fastify' {
  interface FastifyRequest { authenticatedSession: SessionResponse | null }
}

// Email đã có tài khoản: theo yêu cầu sản phẩm ngày 23/11/2026, trả lỗi rõ ràng
// để người dùng chọn email khác (thay cho quy tắc chống dò email trước đó).
const EMAIL_REGISTERED_MESSAGE = 'Email này đã được đăng ký. Vui lòng dùng email khác.';
const ACCEPTED_MESSAGE = 'Yêu cầu đã được xử lý. Kiểm tra email để lấy mã xác minh.';
const INVALID_CODE_MESSAGE = 'Mã xác minh không đúng hoặc đã hết hạn.';
const INVALID_REGISTRATION_MESSAGE = 'Email phải là địa chỉ @gmail.com.';
const INVALID_COMPLETE_MESSAGE = 'Phiên xác minh không hợp lệ hoặc đã hết hạn. Hãy nhập lại mã xác minh.';
const INVALID_PASSWORD_MESSAGE = 'Mật khẩu hoặc thông tin đăng ký chưa hợp lệ (mật khẩu từ 15 ký tự).';
const THROTTLED_MESSAGE = 'Vui lòng chờ trước khi yêu cầu mã xác minh mới.';
const PUBLIC_AUTH_ROUTES = new Set([
  '/auth/login', '/auth/register', '/auth/register/verify', '/auth/register/complete', '/auth/register/resend',
]);

export type AuthDeps = { emailProvider?: EmailProvider; now?: () => Date };

export function registerAuth(app: FastifyInstance, database: Database, config: AuthConfig, deps: AuthDeps = {}) {
  const service = authService(database);
  const registration = registrationService(database, deps.emailProvider ?? emailProviderFromEnv(),
    deps.now ?? (() => new Date()));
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
      (request.method === 'POST' && PUBLIC_AUTH_ROUTES.has(request.routeOptions.url ?? '')) ||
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
      const result = await service.login(parsed.data.identifier, parsed.data.password, request.cookies[config.cookieName]);
      if (!result) return reply.code(401).send({ message: 'Email/tên tài khoản hoặc mật khẩu không đúng.' });
      reply.setCookie(config.cookieName, result.token, { ...cookieOptions, maxAge: sessionSeconds });
      return sessionResponseSchema.parse(result.profile);
    });
    // Đăng ký công khai (CHAKRA-148): bước 1 chỉ nhận email.
    app.post('/auth/register', { config: { rateLimit: { max: 5, timeWindow: '1 minute' } }, bodyLimit: 4096 }, async (request, reply) => {
      const parsed = registerRequestSchema.safeParse(request.body);
      if (!parsed.success) return reply.code(400).send({ message: INVALID_REGISTRATION_MESSAGE });
      const result = await registration.register(parsed.data);
      if (result === 'registered') {
        return reply.code(409).send({ code: 'email_registered', message: EMAIL_REGISTERED_MESSAGE });
      }
      if (result === 'throttled') return reply.code(429).send({ message: THROTTLED_MESSAGE });
      if (result === 'send_failed') app.log.error('Không gửi được email xác minh.');
      return reply.code(202).send({ message: ACCEPTED_MESSAGE });
    });
    app.post('/auth/register/resend', { config: { rateLimit: { max: 3, timeWindow: '1 minute' } }, bodyLimit: 4096 }, async (request, reply) => {
      const parsed = resendVerificationSchema.safeParse(request.body);
      if (!parsed.success) return reply.code(400).send({ message: INVALID_REGISTRATION_MESSAGE });
      const result = await registration.resend(parsed.data.email);
      if (result === 'registered') {
        return reply.code(409).send({ code: 'email_registered', message: EMAIL_REGISTERED_MESSAGE });
      }
      if (result === 'throttled') return reply.code(429).send({ message: THROTTLED_MESSAGE });
      if (result === 'send_failed') app.log.error('Không gửi được email xác minh.');
      return reply.code(202).send({ message: ACCEPTED_MESSAGE });
    });
    app.post('/auth/register/verify', { config: { rateLimit: { max: 10, timeWindow: '1 minute' } }, bodyLimit: 4096 }, async (request, reply) => {
      const parsed = verifyEmailRequestSchema.safeParse(request.body);
      if (!parsed.success) return reply.code(400).send({ message: INVALID_CODE_MESSAGE });
      const token = await registration.verify(parsed.data.email, parsed.data.code);
      if (!token) return reply.code(400).send({ message: INVALID_CODE_MESSAGE });
      // Chưa tạo tài khoản/phiên: token cho phép đặt mật khẩu ở bước cuối.
      return reply.code(200).send(verificationResponseSchema.parse({ verificationToken: token }));
    });
    app.post('/auth/register/complete', { config: { rateLimit: { max: 5, timeWindow: '1 minute' } }, bodyLimit: 4096 }, async (request, reply) => {
      const parsed = completeRegistrationSchema.safeParse(request.body);
      if (!parsed.success) return reply.code(400).send({ message: INVALID_PASSWORD_MESSAGE });
      const token = await registration.complete(parsed.data);
      const profile = token ? await service.session(token) : null;
      if (!token || !profile) return reply.code(400).send({ message: INVALID_COMPLETE_MESSAGE });
      reply.setCookie(config.cookieName, token, { ...cookieOptions, maxAge: sessionSeconds });
      return sessionResponseSchema.parse(profile);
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
