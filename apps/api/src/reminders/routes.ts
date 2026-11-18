import { updateReminderSettingsSchema } from '@companion/shared';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Database } from '../db/database.js';
import { ReminderSettingsError, remindersService } from './service.js';
import { confirmUnsubscribePage, unsubscribedPage, unsubscribeNotFoundPage } from './unsubscribe-page.js';

const HTML_HEADERS = {
  'Content-Type': 'text/html; charset=utf-8',
  'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
} as const;

function tokenFrom(request: FastifyRequest) {
  const { token } = request.query as { token?: unknown };
  return typeof token === 'string' ? token : '';
}

function html(reply: FastifyReply, status: number, body: string) {
  return reply.code(status).headers(HTML_HEADERS).send(body);
}

export function registerReminders(app: FastifyInstance, database: Database) {
  const service = remindersService(database);
  // Email client one-click gửi form urlencoded; route chỉ đọc token trong URL nên bỏ body.
  app.addContentTypeParser('application/x-www-form-urlencoded', { parseAs: 'string', bodyLimit: 256 }, (_request, _body, done) => {
    done(null, null);
  });
  app.after(() => {
    app.get('/reminders', (request) => service.read(request.authenticatedSession!.user.id));
    app.patch('/reminders', { bodyLimit: 256 }, async (request, reply) => {
      const body = updateReminderSettingsSchema.safeParse(request.body);
      if (!body.success) return reply.code(400).send({ message: 'Tùy chọn nhắc học không hợp lệ.' });
      try {
        return await service.update(request.authenticatedSession!.user.id, body.data);
      } catch (error) {
        if (error instanceof ReminderSettingsError && error.code === 'email_missing') {
          return reply.code(409).send({ code: 'email_missing', message: 'Tài khoản chưa có email nhắc học.' });
        }
        if (error instanceof ReminderSettingsError) {
          return reply.code(400).send({ message: 'Thiếu múi giờ để tính giờ nhận.' });
        }
        throw error;
      }
    });

    app.get('/reminders/unsubscribe', async (request, reply) => {
      const token = tokenFrom(request);
      if (!await service.findUnsubscribeTarget(token)) return html(reply, 404, unsubscribeNotFoundPage());
      return html(reply, 200, confirmUnsubscribePage(token));
    });

    // Email client one-click gửi POST không kèm Origin và không có JSON body;
    // token trong URL là thông tin xác thực cho đúng hành động này.
    app.post('/reminders/unsubscribe', { config: { rateLimit: { max: 30, timeWindow: '1 minute' } } }, async (request, reply) => {
      const token = tokenFrom(request);
      if (!await service.unsubscribe(token)) return html(reply, 404, unsubscribeNotFoundPage());
      return html(reply, 200, unsubscribedPage());
    });
  });
}
