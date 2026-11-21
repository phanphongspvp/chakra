import type { ReminderMessage } from './email.js';

// Lớp chuyển đổi nhà cung cấp email. Nghiệp vụ chỉ biết giao diện này,
// không phụ thuộc payload hay lỗi riêng của Resend (CHAKRA-134).
export type ReminderEmailProvider = {
  send(message: ReminderMessage): Promise<{ id: string }>;
};

export class ReminderProviderError extends Error {
  constructor(public code: string) {
    super('Không gửi được email nhắc học.');
  }
}

const RESEND_ENDPOINT = 'https://api.resend.com/emails';

export function resendReminderProvider({
  apiKey, from, fetchImpl = fetch,
}: { apiKey: string; from: string; fetchImpl?: typeof fetch }): ReminderEmailProvider {
  return {
    async send(message) {
      let response: Response;
      try {
        response = await fetchImpl(RESEND_ENDPOINT, {
          method: 'POST',
          headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            from,
            to: [message.to],
            subject: message.subject,
            html: message.html,
            text: message.text,
            headers: {
              'List-Unsubscribe': `<${message.unsubscribeUrl}>`,
              'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
            },
          }),
          signal: AbortSignal.timeout(10000),
        });
      } catch {
        throw new ReminderProviderError('resend_network');
      }
      if (!response.ok) throw new ReminderProviderError(`resend_${response.status}`);
      const body = await response.json().catch(() => null) as { id?: unknown } | null;
      if (typeof body?.id !== 'string' || !body.id) throw new ReminderProviderError('resend_invalid_response');
      return { id: body.id };
    },
  };
}

/** Nhà cung cấp cho máy phát triển và kiểm thử: không gọi mạng, chỉ giữ thư trong bộ nhớ. */
export function fakeReminderProvider(): ReminderEmailProvider & { messages: ReminderMessage[] } {
  const messages: ReminderMessage[] = [];
  return {
    messages,
    async send(message) {
      messages.push(message);
      return { id: `fake-${messages.length}` };
    },
  };
}
