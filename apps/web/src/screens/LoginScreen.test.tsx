import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { LoginScreen } from './LoginScreen';

const setup = (overrides: Partial<Parameters<typeof LoginScreen>[0]> = {}) => {
  const onLogin = vi.fn().mockResolvedValue(undefined);
  const onRetryLogout = vi.fn().mockResolvedValue(undefined);
  render(<LoginScreen busy={false} message="" logoutFailed={false} onLogin={onLogin} onRetryLogout={onRetryLogout} {...overrides} />);
  return { onLogin, onRetryLogout };
};

describe('màn hình đăng nhập', () => {
  it('gửi tài khoản, xóa mật khẩu ngay và giữ tên tài khoản', async () => {
    const { onLogin } = setup();
    fireEvent.change(screen.getByLabelText('Tên tài khoản'), { target: { value: 'learner_a' } });
    fireEvent.change(screen.getByLabelText('Mật khẩu'), { target: { value: 'fake-testing-password-only-123' } });

    fireEvent.click(screen.getByRole('button', { name: 'Đăng nhập' }));

    await waitFor(() => expect(onLogin).toHaveBeenCalledWith('learner_a', 'fake-testing-password-only-123'));
    expect((screen.getByLabelText('Mật khẩu') as HTMLInputElement).value).toBe('');
    expect((screen.getByLabelText('Tên tài khoản') as HTMLInputElement).value).toBe('learner_a');
  });

  it('hiển thị lỗi đăng nhập và vô hiệu hóa nút khi đang xử lý', () => {
    setup({ busy: true, message: 'Không thể đăng nhập. Kiểm tra tài khoản và mật khẩu, rồi thử lại.' });

    expect(screen.getByRole('alert').textContent).toContain('Không thể đăng nhập');
    expect((screen.getByRole('button', { name: 'Đang xử lý…' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('cho thử đăng xuất lại khi lần trước chưa xác nhận', () => {
    const { onRetryLogout } = setup({ logoutFailed: true, message: 'Chưa xác nhận đăng xuất trên máy chủ.' });

    expect(screen.getByRole('alert').textContent).toContain('Chưa xác nhận');
    fireEvent.click(screen.getByRole('button', { name: 'Thử đăng xuất lại' }));
    expect(onRetryLogout).toHaveBeenCalledTimes(1);
  });

  it('hiện và ẩn mật khẩu bằng nút có nhãn rõ ràng', () => {
    setup();
    const input = screen.getByLabelText('Mật khẩu') as HTMLInputElement;
    expect(input.type).toBe('password');

    fireEvent.click(screen.getByRole('button', { name: 'Hiện mật khẩu' }));
    expect(input.type).toBe('text');
    expect(screen.getByRole('button', { name: 'Ẩn mật khẩu' }).getAttribute('aria-pressed')).toBe('true');

    fireEvent.click(screen.getByRole('button', { name: 'Ẩn mật khẩu' }));
    expect(input.type).toBe('password');
  });

  it('chỉ hiển thị hướng dẫn hỗ trợ thật, không có khôi phục mật khẩu tự động', () => {
    setup();

    expect(screen.getByText('Cần hỗ trợ đăng nhập?')).toBeTruthy();
    expect(screen.getByText(/Liên hệ chủ hệ thống/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /quên mật khẩu/i })).toBeNull();
  });
});
