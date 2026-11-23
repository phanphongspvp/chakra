import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { SessionController } from '../hooks/useSession';
import { ProfileScreen } from './ProfileScreen';

const user = {
  id: '00000000-0000-4000-8000-000000000010',
  username: 'linh.nguyen',
  createdAt: '2026-10-19T00:00:00.000Z',
  autoDifficulty: true,
};

function makeSession(overrides: Partial<SessionController> = {}): SessionController {
  return {
    session: { user, expiresAt: new Date(Date.now() + 3_600_000).toISOString() },
    checking: false,
    busy: false,
    message: '',
    logoutFailed: false,
    login: vi.fn(async () => {}),
    register: vi.fn(async () => 'accepted' as const),
    resendVerification: vi.fn(async () => 'accepted' as const),
    verifyEmail: vi.fn(async () => ({ outcome: 'ok' as const, token: 'a'.repeat(64) })),
    completeRegistration: vi.fn(async () => 'ok' as const),
    logout: vi.fn(async () => {}),
    setAutoDifficulty: vi.fn(),
    ...overrides,
  };
}

const okHealth = () => new Response(JSON.stringify({ status: 'ok' }));
const reminderSettings = {
  enabled: false, hour: 19, timezone: 'Asia/Ho_Chi_Minh', email: 'linh@example.com',
};
const okReminders = () => new Response(JSON.stringify(reminderSettings));
const requestUrl = (input: RequestInfo | URL) => (typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
const routedFetch = (health: (url: string) => Promise<Response> | Response) => vi.fn((input: RequestInfo | URL) => {
  const url = requestUrl(input);
  return url.includes('/reminders') ? Promise.resolve(okReminders()) : Promise.resolve().then(() => health(url));
});

describe('Hồ sơ', () => {
  it('hiện tài khoản, nút đăng xuất và nội dung quyền riêng tư đã duyệt', async () => {
    vi.stubGlobal('fetch', routedFetch(() => okHealth()));
    const session = makeSession();
    render(<ProfileScreen session={session} />);

    expect(screen.getByRole('heading', { level: 1, name: 'linh.nguyen' })).toBeTruthy();
    expect(screen.getByText('Tài khoản của bạn.')).toBeTruthy();
    expect(screen.getByText('Quyền riêng tư')).toBeTruthy();
    expect(screen.getByText(/Email đã xác minh khi đăng ký/)).toBeTruthy();
    // Mockup còn câu chờ chủ hệ thống; bản phát hành không được hiện placeholder này.
    expect(screen.queryByText(/Nội dung chính thức do chủ hệ thống cung cấp/)).toBeNull();

    const logout = screen.getByRole('button', { name: 'Đăng xuất' });
    expect(logout.className).toContain('button-primary');
    fireEvent.click(logout);
    expect(session.logout).toHaveBeenCalledTimes(1);

    // Trạng thái kết nối thật từ /api/health và email nhắc học do chủ hệ thống cấp.
    expect(await screen.findByText('Đã kết nối')).toBeTruthy();
    expect(await screen.findByText('Email: linh@example.com')).toBeTruthy();
  });

  it('giữ trạng thái đang xử lý và lỗi đăng xuất', () => {
    vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {})));
    render(<ProfileScreen session={makeSession({ busy: true, message: 'Chưa xác nhận đăng xuất trên máy chủ.' })} />);

    const logout = screen.getByRole('button', { name: 'Đang xử lý…' });
    expect(logout).toHaveProperty('disabled', true);
    expect(screen.getByRole('alert').textContent).toBe('Chưa xác nhận đăng xuất trên máy chủ.');
  });

  it('hiện trạng thái đang kiểm tra rồi cho kiểm tra lại kết nối', async () => {
    let healthCalls = 0;
    vi.stubGlobal('fetch', routedFetch(() => { healthCalls += 1; return okHealth(); }));
    render(<ProfileScreen session={makeSession()} />);

    expect(screen.getAllByRole('status').map((node) => node.textContent)).toContain('Đang kiểm tra…');
    expect(screen.getByRole('button', { name: 'Đang kiểm tra…' })).toHaveProperty('disabled', true);

    expect(await screen.findByText('Đã kết nối')).toBeTruthy();
    expect(screen.getByText('Web và API đang liên lạc bình thường.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Kiểm tra lại' }));

    expect(screen.getAllByRole('status').map((node) => node.textContent)).toContain('Đang kiểm tra…');
    expect(await screen.findByText('Đã kết nối')).toBeTruthy();
    expect(healthCalls).toBe(2);
  });

  it('hiện API không khả dụng và phục hồi sau khi kiểm tra lại', async () => {
    let healthCalls = 0;
    vi.stubGlobal('fetch', routedFetch(() => {
      healthCalls += 1;
      if (healthCalls === 1) throw new TypeError('Failed to fetch');
      return okHealth();
    }));
    render(<ProfileScreen session={makeSession()} />);

    expect(await screen.findByText('Không khả dụng')).toBeTruthy();
    expect(screen.getByText('Không kết nối được API. Kiểm tra API đang chạy rồi thử lại.')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Kiểm tra lại' }));
    expect(await screen.findByText('Đã kết nối')).toBeTruthy();
  });
});
