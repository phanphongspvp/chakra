import { describe, expect, it, vi } from 'vitest';
import { fakeEmailProvider, resendEmailProvider, EmailProviderError } from './provider.js';

const message = {
  to: 'learner@gmail.com',
  subject: 'Mã xác minh',
  text: 'Nội dung chung',
  html: '<p>Nội dung chung</p>',
};

describe('nhà cung cấp email dùng chung (Resend)', () => {
  it('gửi đúng payload và chỉ gắn header do thư yêu cầu', async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ id: 'email_123' }), { status: 200 }));
    const provider = resendEmailProvider({ apiKey: 're_test', from: 'Học <noreply@example.com>', fetchImpl });
    expect(await provider.send(message)).toEqual({ id: 'email_123' });

    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.resend.com/emails');
    expect(init.headers).toMatchObject({ Authorization: 'Bearer re_test', 'Content-Type': 'application/json' });
    const body = JSON.parse(String(init.body)) as Record<string, unknown>;
    expect(body).toEqual({
      from: 'Học <noreply@example.com>',
      to: ['learner@gmail.com'],
      subject: message.subject,
      text: message.text,
      html: message.html,
    });
  });

  it('chuyển tiếp header tuỳ chọn của thư', async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ id: 'email_123' }), { status: 200 }));
    await resendEmailProvider({ apiKey: 're_test', from: 'noreply@example.com', fetchImpl }).send({
      ...message, headers: { 'List-Unsubscribe': '<https://api.example/unsubscribe?token=abc>' },
    });
    const [, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(JSON.parse(String(init.body))).toMatchObject({
      headers: { 'List-Unsubscribe': '<https://api.example/unsubscribe?token=abc>' },
    });
  });

  it('ánh xạ lỗi HTTP, lỗi mạng và phản hồi sai thành mã ổn định', async () => {
    const rejected = resendEmailProvider({
      apiKey: 're_test', from: 'noreply@example.com',
      fetchImpl: async () => new Response('{}', { status: 422 }),
    });
    await expect(rejected.send(message)).rejects.toEqual(new EmailProviderError('resend_422'));

    const offline = resendEmailProvider({
      apiKey: 're_test', from: 'noreply@example.com',
      fetchImpl: async () => { throw new TypeError('mất mạng'); },
    });
    await expect(offline.send(message)).rejects.toMatchObject({ code: 'resend_network' });

    const invalid = resendEmailProvider({
      apiKey: 're_test', from: 'noreply@example.com',
      fetchImpl: async () => new Response('{}', { status: 200 }),
    });
    await expect(invalid.send(message)).rejects.toMatchObject({ code: 'resend_invalid_response' });
  });
});

describe('nhà cung cấp email giả', () => {
  it('giữ thư trong bộ nhớ và không gọi mạng', async () => {
    const provider = fakeEmailProvider();
    expect(await provider.send(message)).toEqual({ id: 'fake-1' });
    expect(provider.messages).toEqual([message]);
  });
});
