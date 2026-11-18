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
    logout: vi.fn(async () => {}),
    setAutoDifficulty: vi.fn(),
    ...overrides,
  };
}

const okHealth = () => new Response(JSON.stringify({ status: 'ok' }));

describe('Hồ sơ', () => {
  it('hiện tài khoản, nút đăng xuất và nội dung quyền riêng tư đã duyệt', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(okHealth()));
    const session = makeSession();
    render(<ProfileScreen session={session} />);

    expect(screen.getByRole('heading', { level: 1, name: 'linh.nguyen' })).toBeTruthy();
    expect(screen.getByText('Tài khoản do chủ hệ thống cấp.')).toBeTruthy();
    expect(screen.getByText('Quyền riêng tư')).toBeTruthy();
    expect(screen.getByText('Chỉ nhập nội dung luyện tập giả cho tới khi điều kiện sao lưu dữ liệu được xác nhận. Không nhập thông tin cá nhân.')).toBeTruthy();
    // Mockup còn câu chờ chủ hệ thống; bản phát hành không được hiện placeholder này.
    expect(screen.queryByText(/Nội dung chính thức do chủ hệ thống cung cấp/)).toBeNull();

    const logout = screen.getByRole('button', { name: 'Đăng xuất' });
    expect(logout.className).toContain('button-primary');
    fireEvent.click(logout);
    expect(session.logout).toHaveBeenCalledTimes(1);

    // Trạng thái kết nối thật từ /api/health.
    expect(await screen.findByText('Đã kết nối')).toBeTruthy();
  });

  it('giữ trạng thái đang xử lý và lỗi đăng xuất', () => {
    vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {})));
    render(<ProfileScreen session={makeSession({ busy: true, message: 'Chưa xác nhận đăng xuất trên máy chủ.' })} />);

    const logout = screen.getByRole('button', { name: 'Đang xử lý…' });
    expect(logout).toHaveProperty('disabled', true);
    expect(screen.getByRole('alert').textContent).toBe('Chưa xác nhận đăng xuất trên máy chủ.');
  });

  it('hiện trạng thái đang kiểm tra rồi cho kiểm tra lại kết nối', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(okHealth())
      .mockResolvedValueOnce(okHealth());
    vi.stubGlobal('fetch', fetchMock);
    render(<ProfileScreen session={makeSession()} />);

    expect(screen.getByRole('status').textContent).toBe('Đang kiểm tra…');
    expect(screen.getByRole('button', { name: 'Đang kiểm tra…' })).toHaveProperty('disabled', true);

    expect(await screen.findByText('Đã kết nối')).toBeTruthy();
    expect(screen.getByText('Web và API đang liên lạc bình thường.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Kiểm tra lại' }));

    expect(screen.getByRole('status').textContent).toBe('Đang kiểm tra…');
    expect(await screen.findByText('Đã kết nối')).toBeTruthy();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('hiện API không khả dụng và phục hồi sau khi kiểm tra lại', async () => {
    vi.stubGlobal('fetch', vi.fn()
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(okHealth()));
    render(<ProfileScreen session={makeSession()} />);

    expect(await screen.findByText('Không khả dụng')).toBeTruthy();
    expect(screen.getByText('Không kết nối được API. Kiểm tra API đang chạy rồi thử lại.')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Kiểm tra lại' }));
    expect(await screen.findByText('Đã kết nối')).toBeTruthy();
  });
});
