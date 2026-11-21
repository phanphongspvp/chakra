import { describe, expect, it, vi } from 'vitest';
import { fakeReminderProvider, ReminderProviderError, resendReminderProvider } from './provider.js';

const message = {
  to: 'learner@example.com',
  subject: 'Một buổi luyện tiếng Anh hôm nay?',
  text: 'Nội dung chung',
  html: '<p>Nội dung chung</p>',
  unsubscribeUrl: 'https://api.example/reminders/unsubscribe?token=abc',
};

describe('nhà cung cấp Resend', () => {
  it('gửi đúng payload, header một-chạm và không chứa dữ liệu học tập', async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ id: 'email_123' }), { status: 200 }));
    const provider = resendReminderProvider({ apiKey: 're_test', from: 'Học <noreply@example.com>', fetchImpl });
    expect(await provider.send(message)).toEqual({ id: 'email_123' });

    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.resend.com/emails');
    expect(init.headers).toMatchObject({ Authorization: 'Bearer re_test', 'Content-Type': 'application/json' });
    const body = JSON.parse(String(init.body)) as Record<string, unknown>;
    expect(body).toMatchObject({
      from: 'Học <noreply@example.com>',
      to: ['learner@example.com'],
      subject: message.subject,
      text: message.text,
      html: message.html,
      headers: {
        'List-Unsubscribe': `<${message.unsubscribeUrl}>`,
        'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
      },
    });
    expect(JSON.stringify(body)).not.toContain('bản chép lời');
  });

  it('ánh xạ lỗi HTTP và lỗi mạng thành mã ổn định', async () => {
    const rejected = resendReminderProvider({
      apiKey: 're_test', from: 'noreply@example.com',
      fetchImpl: async () => new Response('{}', { status: 422 }),
    });
    await expect(rejected.send(message)).rejects.toEqual(new ReminderProviderError('resend_422'));

    const offline = resendReminderProvider({
      apiKey: 're_test', from: 'noreply@example.com',
      fetchImpl: async () => { throw new TypeError('mất mạng'); },
    });
    await expect(offline.send(message)).rejects.toMatchObject({ code: 'resend_network' });

    const invalid = resendReminderProvider({
      apiKey: 're_test', from: 'noreply@example.com',
      fetchImpl: async () => new Response('{}', { status: 200 }),
    });
    await expect(invalid.send(message)).rejects.toMatchObject({ code: 'resend_invalid_response' });
  });
});

describe('nhà cung cấp giả', () => {
  it('giữ thư trong bộ nhớ và không gọi mạng', async () => {
    const provider = fakeReminderProvider();
    expect(await provider.send(message)).toEqual({ id: 'fake-1' });
    expect(provider.messages).toEqual([message]);
  });
});
