import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { detectTimezone } from '../lib/reminders';
import { ReminderSettings } from './ReminderSettings';

const settings = {
  enabled: false,
  hour: 19,
  timezone: 'Asia/Ho_Chi_Minh',
  email: 'ban@example.com',
};
const json = (body: object, status = 200) => new Response(JSON.stringify(body), { status });

describe('Nhắc học qua email', () => {
  it('hiện email, giờ mặc định và gửi PATCH khi bật', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(json(settings))
      .mockResolvedValueOnce(json({ ...settings, enabled: true }));
    vi.stubGlobal('fetch', fetchMock);
    render(<ReminderSettings />);

    expect(await screen.findByText('Email: ban@example.com')).toBeTruthy();
    expect((screen.getByLabelText('Giờ nhận') as HTMLSelectElement).value).toBe('19');
    const toggle = screen.getByRole('checkbox', { name: 'Bật nhắc qua email' }) as HTMLInputElement;
    expect(toggle.checked).toBe(false);
    expect(toggle.disabled).toBe(false);

    fireEvent.click(toggle);
    await waitFor(() => { expect(toggle.checked).toBe(true); });

    const [, init] = fetchMock.mock.calls[1] as [string, RequestInit];
    expect(init.method).toBe('PATCH');
    expect(JSON.parse(String(init.body))).toEqual({ enabled: true, hour: 19, timezone: detectTimezone() });
  });

  it('đổi giờ nhận và giữ nguyên trạng thái bật', async () => {
    const enabled = { ...settings, enabled: true };
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(json(enabled))
      .mockResolvedValueOnce(json({ ...enabled, hour: 20 }));
    vi.stubGlobal('fetch', fetchMock);
    render(<ReminderSettings />);

    const hour = await screen.findByLabelText('Giờ nhận');
    expect((hour as HTMLSelectElement).value).toBe('19');
    fireEvent.change(hour, { target: { value: '20' } });
    await waitFor(() => { expect((screen.getByLabelText('Giờ nhận') as HTMLSelectElement).value).toBe('20'); });

    const [, init] = fetchMock.mock.calls[1] as [string, RequestInit];
    expect(JSON.parse(String(init.body))).toEqual({ enabled: true, hour: 20, timezone: detectTimezone() });
  });

  it('không cho bật khi tài khoản chưa có email', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(json({ ...settings, email: null })));
    render(<ReminderSettings />);

    expect(await screen.findByText(/Chưa có email nhắc học/)).toBeTruthy();
    expect(screen.queryByRole('checkbox')).toBeNull();
  });

  it('lưu lỗi thì giữ trạng thái cũ và hiện thông báo', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(json(settings))
      .mockResolvedValueOnce(json({ message: 'lỗi' }, 500));
    vi.stubGlobal('fetch', fetchMock);
    render(<ReminderSettings />);

    const toggle = await screen.findByRole('checkbox', { name: 'Bật nhắc qua email' }) as HTMLInputElement;
    fireEvent.click(toggle);
    expect(await screen.findByText('Chưa lưu được tùy chọn nhắc học. Hãy thử lại.')).toBeTruthy();
    expect(toggle.checked).toBe(false);
  });

  it('tải lỗi có nút thử lại', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(json({ message: 'lỗi' }, 500))
      .mockResolvedValueOnce(json(settings));
    vi.stubGlobal('fetch', fetchMock);
    render(<ReminderSettings />);

    expect(await screen.findByText('Chưa tải được tùy chọn nhắc học.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
    expect(await screen.findByText('Email: ban@example.com')).toBeTruthy();
  });
});
