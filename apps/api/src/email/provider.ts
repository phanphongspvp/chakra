// Lớp chuyển đổi nhà cung cấp email dùng chung cho nhắc học (CHAKRA-134) và
// mã xác minh đăng ký (CHAKRA-148). Nghiệp vụ chỉ biết giao diện này,
// không phụ thuộc payload hay lỗi riêng của Resend.
export type EmailMessage = {
  to: string;
  subject: string;
  text: string;
  html: string;
  headers?: Record<string, string>;
};

export type EmailProvider = {
  send(message: EmailMessage): Promise<{ id: string }>;
};

export class EmailProviderError extends Error {
  constructor(public code: string) {
    super('Không gửi được email.');
  }
}

const RESEND_ENDPOINT = 'https://api.resend.com/emails';

export function resendEmailProvider({
  apiKey, from, fetchImpl = fetch,
}: { apiKey: string; from: string; fetchImpl?: typeof fetch }): EmailProvider {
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
            ...(message.headers ? { headers: message.headers } : {}),
          }),
          signal: AbortSignal.timeout(10000),
        });
      } catch {
        throw new EmailProviderError('resend_network');
      }
      if (!response.ok) throw new EmailProviderError(`resend_${response.status}`);
      const body = await response.json().catch(() => null) as { id?: unknown } | null;
      if (typeof body?.id !== 'string' || !body.id) throw new EmailProviderError('resend_invalid_response');
      return { id: body.id };
    },
  };
}

/** Nhà cung cấp cho máy phát triển và kiểm thử: không gọi mạng, chỉ giữ thư trong bộ nhớ. */
export function fakeEmailProvider(): EmailProvider & { messages: EmailMessage[] } {
  const messages: EmailMessage[] = [];
  return {
    messages,
    async send(message) {
      messages.push(message);
      return { id: `fake-${messages.length}` };
    },
  };
}
